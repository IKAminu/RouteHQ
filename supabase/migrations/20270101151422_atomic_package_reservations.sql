create table if not exists public.routehq_package_reservations (
  agency_id uuid not null,
  booking_id uuid not null,
  package_id uuid not null,
  party_size integer not null check (party_size > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (agency_id, booking_id),
  constraint routehq_package_reservations_booking_fkey
    foreign key (agency_id, booking_id) references public.bookings (agency_id, id) on delete cascade,
  constraint routehq_package_reservations_package_fkey
    foreign key (agency_id, package_id) references public.packages (agency_id, id) on delete restrict
);

create index if not exists routehq_package_reservations_package_idx
  on public.routehq_package_reservations (agency_id, package_id);

alter table public.routehq_package_reservations enable row level security;
revoke all on public.routehq_package_reservations from public, anon, authenticated;

insert into public.routehq_package_reservations (agency_id, booking_id, package_id, party_size)
select b.agency_id, b.id, b.package_id, greatest(1, b.traveller_count)
from public.bookings b
where b.package_id is not null and b.status not in ('enquiry', 'cancelled')
on conflict (agency_id, booking_id) do nothing;

create or replace function public.routehq_sync_package_reservation()
returns trigger language plpgsql security definer set search_path = public, pg_temp
as $function$
declare
  v_existing_package_id uuid;
  v_existing_party_size integer;
  v_delta integer;
  v_capacity integer;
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
  select package_id, party_size into v_existing_package_id, v_existing_party_size
  from public.routehq_package_reservations
  where agency_id = new.agency_id and booking_id = new.id for update;

  if v_existing_package_id is not null and (not v_reserves or v_existing_package_id is distinct from new.package_id) then
    update public.packages
    set capacity = case when capacity is null then null else capacity + v_existing_party_size end,
        status = case when capacity is not null and status = 'full' then 'published' else status end,
        updated_at = now()
    where agency_id = new.agency_id and id = v_existing_package_id;
    delete from public.routehq_package_reservations where agency_id = new.agency_id and booking_id = new.id;
    v_existing_package_id := null;
    v_existing_party_size := 0;
  end if;

  if v_reserves then
    v_delta := greatest(1, new.traveller_count) - coalesce(v_existing_party_size, 0);
    select capacity into v_capacity from public.packages
    where agency_id = new.agency_id and id = new.package_id for update;
    if not found then
      raise exception 'The selected package is not available in this agency workspace.' using errcode = '23503';
    end if;
    if v_delta > 0 and v_capacity is not null and v_capacity < v_delta then
      raise exception 'This package does not have enough remaining places.' using errcode = '23514';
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
    insert into public.routehq_package_reservations (agency_id, booking_id, package_id, party_size, updated_at)
    values (new.agency_id, new.id, new.package_id, greatest(1, new.traveller_count), now())
    on conflict (agency_id, booking_id) do update
      set package_id = excluded.package_id, party_size = excluded.party_size, updated_at = now();
  end if;
  return new;
end;
$function$;

drop trigger if exists routehq_sync_package_reservation_after_write on public.bookings;
create trigger routehq_sync_package_reservation_after_write
after insert or update of package_id, traveller_count, status on public.bookings
for each row execute function public.routehq_sync_package_reservation();

drop trigger if exists routehq_release_package_reservation_before_delete on public.bookings;
create trigger routehq_release_package_reservation_before_delete
before delete on public.bookings
for each row execute function public.routehq_sync_package_reservation();

create or replace function public.set_routehq_package_capacity(_package_id uuid, _capacity integer)
returns integer language plpgsql security definer set search_path = public, pg_temp
as $function$
declare
  v_agency_id uuid;
  v_reserved integer;
begin
  select agency_id into v_agency_id from public.get_my_agency_context() limit 1;
  if v_agency_id is null then
    raise exception 'An active agency workspace is required.' using errcode = '42501';
  end if;
  perform 1 from public.packages where agency_id = v_agency_id and id = _package_id for update;
  if not found then
    raise exception 'Package not found in the active agency workspace.' using errcode = 'P0002';
  end if;
  select coalesce(sum(party_size), 0)::integer into v_reserved
  from public.routehq_package_reservations where agency_id = v_agency_id and package_id = _package_id;
  if _capacity is not null and _capacity < v_reserved then
    raise exception 'Package capacity cannot be lower than the number of already reserved places (%).', v_reserved using errcode = '23514';
  end if;
  update public.packages
  set capacity = _capacity,
      status = case when _capacity = 0 and status = 'published' then 'full'
                    when _capacity > 0 and status = 'full' then 'published' else status end,
      updated_at = now()
  where agency_id = v_agency_id and id = _package_id;
  return _capacity;
end;
$function$;

revoke all on function public.set_routehq_package_capacity(uuid, integer) from public, anon;
grant execute on function public.set_routehq_package_capacity(uuid, integer) to authenticated;
