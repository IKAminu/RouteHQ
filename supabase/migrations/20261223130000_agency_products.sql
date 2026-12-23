-- Additive product catalogue. Apply before deploying the Products page.
begin;
create table public.agency_products (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.agencies(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 160),
  category text not null check (category in ('Visa','Ticket','Hotel','Transport','Custom')),
  supplier text,
  cost_minor bigint not null default 0 check (cost_minor >= 0),
  price_minor bigint not null check (price_minor > 0),
  status text not null default 'Active' check (status in ('Active','Archived')),
  notes text,
  created_at timestamptz not null default now()
);
create index agency_products_agency_idx on public.agency_products(agency_id);
alter table public.agency_products enable row level security;
grant select, insert, update, delete on public.agency_products to authenticated;
insert into public.permissions(code,module,action,description)
select 'products.' || a, 'products', a, 'Products: ' || a
from unnest(array['view','create','update','delete']) as a
on conflict (code) do nothing;
-- Match existing package permissions for each role.
insert into public.role_permissions(role_id,permission_code)
select rp.role_id, replace(rp.permission_code,'packages.','products.')
from public.role_permissions rp
where rp.permission_code in ('packages.view','packages.create','packages.update','packages.delete')
on conflict do nothing;
create policy products_view on public.agency_products for select to authenticated
using (exists (select 1 from public.get_my_agency_context() c where c.agency_id = agency_products.agency_id and c.plan_code in ('growth','pro')) and app_private.has_agency_permission(agency_id,'products.view'));
create policy products_create on public.agency_products for insert to authenticated
with check (exists (select 1 from public.get_my_agency_context() c where c.agency_id = agency_products.agency_id and c.plan_code in ('growth','pro')) and app_private.has_agency_permission(agency_id,'products.create'));
create policy products_update on public.agency_products for update to authenticated
using (exists (select 1 from public.get_my_agency_context() c where c.agency_id = agency_products.agency_id and c.plan_code in ('growth','pro')) and app_private.has_agency_permission(agency_id,'products.update'))
with check (exists (select 1 from public.get_my_agency_context() c where c.agency_id = agency_products.agency_id and c.plan_code in ('growth','pro')) and app_private.has_agency_permission(agency_id,'products.update'));
create policy products_delete on public.agency_products for delete to authenticated
using (exists (select 1 from public.get_my_agency_context() c where c.agency_id = agency_products.agency_id and c.plan_code in ('growth','pro')) and app_private.has_agency_permission(agency_id,'products.delete'));
commit;
