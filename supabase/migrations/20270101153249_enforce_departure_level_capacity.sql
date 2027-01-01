alter table public.routehq_package_reservations
  add column if not exists departure_id text;

create index if not exists routehq_package_reservations_departure_idx
  on public.routehq_package_reservations (agency_id, package_id, departure_id)
  where departure_id is not null;

create or replace function public.routehq_sync_package_reservation()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_existing_package_id uuid;
  v_existing_party_size integer;
  v_existing_departure_id text;
  v_new_departure_id text;
  v_delta integer;
  v_capacity integer;
  v_departure_capacity integer;
  v_departure_status text;
  v_departure_reserved integer;
  v_reserves boolean;
begin
  if tg_op = 'DELETE' then
    delete from public.routehq_package_reservations
    where agency_id = old.agency_id and booking_id = old.id
    returning package_id, party_size into v_existing_package_id, v_existing_party_size;
    if v_existing_package_id is not null then
      update public.packages
      set capacity = case when capacity is null then null else capacity + v_existing_party_size end,
          status = case when capacity is not null and status = 'full' then 'published' else status end,
          updated_at = now()
      where agency_id = old.agency_id and id = v_existing_package_id;
    end if;
    return old;
  end if;

  v_reserves := new.package_id is not null and new.status not in ('enquiry', 'cancelled');
  v_new_departure_id := nullif(new.metadata->>'departureId', '');

  select package_id, party_size, departure_id
  into v_existing_package_id, v_existing_party_size, v_existing_departure_id
  from public.routehq_package_reservations
  where agency_id = new.agency_id and booking_id = new.id
  for update;

  if v_existing_package_id is not null
     and (not v_reserves or v_existing_package_id is distinct from new.package_id
       or v_existing_departure_id is distinct from v_new_departure_id) then
    update public.packages
    set capacity = case when capacity is null then null else capacity + v_existing_party_size end,
        status = case when capacity is not null and status = 'full' then 'published' else status end,
        updated_at = now()
    where agency_id = new.agency_id and id = v_existing_package_id;
    delete from public.routehq_package_reservations
    where agency_id = new.agency_id and booking_id = new.id;
    v_existing_package_id := null;
    v_existing_party_size := 0;
  end if;

  if v_reserves then
    v_delta := greatest(1, new.traveller_count) - coalesce(v_existing_party_size, 0);
    select capacity into v_capacity
    from public.packages
    where agency_id = new.agency_id and id = new.package_id
    for update;
    if not found then
      raise exception 'The selected package is not available in this agency workspace.' using errcode = '23503';
    end if;
    if v_delta > 0 and v_capacity is not null and v_capacity < v_delta then
      raise exception 'This package does not have enough remaining places.' using errcode = '23514';
    end if;

    if v_new_departure_id is not null then
      select nullif(departure->>'capacity','')::integer, coalesce(departure->>'status','Open')
      into v_departure_capacity, v_departure_status
      from public.packages p
      cross join lateral jsonb_array_elements(coalesce(p.metadata->'departures','[]'::jsonb)) departure
      where p.agency_id = new.agency_id and p.id = new.package_id
        and departure->>'id' = v_new_departure_id;
      if not found then raise exception 'The selected departure does not belong to this package.' using errcode = '23503'; end if;
      if v_departure_status = 'Closed' then raise exception 'The selected departure is closed.' using errcode = '23514'; end if;
      select coalesce(sum(party_size),0)::integer into v_departure_reserved
      from public.routehq_package_reservations
      where agency_id = new.agency_id and package_id = new.package_id
        and departure_id = v_new_departure_id and booking_id <> new.id;
      if v_departure_capacity is not null
         and v_departure_reserved + greatest(1,new.traveller_count) > v_departure_capacity then
        raise exception 'This departure does not have enough remaining places.' using errcode = '23514';
      end if;
    end if;

    if v_delta <> 0 then
      update public.packages
      set capacity = case when capacity is null then null else capacity - v_delta end,
          status = case
            when capacity is not null and capacity - v_delta <= 0 and status = 'published' then 'full'
            when capacity is not null and capacity - v_delta > 0 and status = 'full' then 'published'
            else status end,
          updated_at = now()
      where agency_id = new.agency_id and id = new.package_id;
    end if;
    insert into public.routehq_package_reservations (agency_id, booking_id, package_id, departure_id, party_size, updated_at)
    values (new.agency_id, new.id, new.package_id, v_new_departure_id, greatest(1,new.traveller_count), now())
    on conflict (agency_id, booking_id) do update
      set package_id = excluded.package_id, departure_id = excluded.departure_id,
          party_size = excluded.party_size, updated_at = now();
  end if;
  return new;
end;
$function$;

drop trigger if exists routehq_sync_package_reservation_after_write on public.bookings;
create trigger routehq_sync_package_reservation_after_write
after insert or update of package_id, traveller_count, status, metadata
on public.bookings for each row execute function public.routehq_sync_package_reservation();

create or replace function public.routehq_validate_package_departures()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_reservation record;
  v_departure_capacity integer;
  v_departure_status text;
begin
  for v_reservation in
    select departure_id, sum(party_size)::integer as party_size
    from public.routehq_package_reservations
    where agency_id = new.agency_id and package_id = new.id and departure_id is not null
    group by departure_id
  loop
    select nullif(departure->>'capacity','')::integer, coalesce(departure->>'status','Open')
    into v_departure_capacity, v_departure_status
    from jsonb_array_elements(coalesce(new.metadata->'departures','[]'::jsonb)) departure
    where departure->>'id' = v_reservation.departure_id;
    if not found then raise exception 'A departure with active bookings cannot be removed from this package.' using errcode = '23514'; end if;
    if v_departure_status = 'Closed' then raise exception 'A departure with active bookings cannot be closed.' using errcode = '23514'; end if;
    if v_departure_capacity is not null and v_departure_capacity < v_reservation.party_size then
      raise exception 'Departure capacity cannot be lower than its existing reservations (%).', v_reservation.party_size using errcode = '23514';
    end if;
  end loop;
  return new;
end;
$function$;

drop trigger if exists routehq_validate_package_departures_before_update on public.packages;
create trigger routehq_validate_package_departures_before_update
before update of metadata on public.packages
for each row execute function public.routehq_validate_package_departures();

revoke all on function public.routehq_sync_package_reservation() from public, anon, authenticated;
revoke all on function public.routehq_validate_package_departures() from public, anon, authenticated;
