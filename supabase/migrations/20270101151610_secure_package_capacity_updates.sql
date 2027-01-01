create or replace function public.set_routehq_package_capacity(_package_id uuid, _capacity integer)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_agency_id uuid;
  v_reserved integer;
begin
  select agency_id into v_agency_id from public.get_my_agency_context() limit 1;
  if v_agency_id is null then raise exception 'An active agency workspace is required.' using errcode = '42501'; end if;
  if not app_private.is_platform_admin() and not app_private.has_agency_permission(v_agency_id, 'packages.update') then
    raise exception 'You do not have permission to update package capacity.' using errcode = '42501';
  end if;
  perform 1 from public.packages where agency_id = v_agency_id and id = _package_id for update;
  if not found then raise exception 'Package not found in the active agency workspace.' using errcode = 'P0002'; end if;
  select coalesce(sum(party_size), 0)::integer into v_reserved from public.routehq_package_reservations where agency_id = v_agency_id and package_id = _package_id;
  if _capacity is not null and _capacity < v_reserved then
    raise exception 'Package capacity cannot be lower than the number of already reserved places (%).', v_reserved using errcode = '23514';
  end if;
  update public.packages set capacity = _capacity,
    status = case when _capacity = 0 and status = 'published' then 'full' when _capacity > 0 and status = 'full' then 'published' else status end,
    updated_at = now()
  where agency_id = v_agency_id and id = _package_id;
  return _capacity;
end;
$function$;
revoke all on function public.set_routehq_package_capacity(uuid, integer) from public, anon;
grant execute on function public.set_routehq_package_capacity(uuid, integer) to authenticated;