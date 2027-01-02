create table if not exists public.booking_products (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.agencies(id) on delete cascade,
  booking_id uuid not null references public.bookings(id) on delete cascade,
  product_id uuid references public.agency_products(id) on delete set null,
  product_name text not null,
  category text not null check (category in ('Visa','Ticket','Hotel','Transport','Custom')),
  supplier text,
  quantity integer not null default 1 check (quantity between 1 and 10000),
  unit_price_minor bigint not null check (unit_price_minor > 0),
  line_total_minor bigint,
  created_at timestamptz not null default now()
);

create index if not exists booking_products_agency_booking_idx
  on public.booking_products (agency_id, booking_id);

alter table public.booking_products enable row level security;
grant select, insert, update, delete on public.booking_products to authenticated;

drop policy if exists booking_products_select on public.booking_products;
create policy booking_products_select
on public.booking_products for select to authenticated
using (
  app_private.has_agency_permission(agency_id, 'bookings.view')
  and app_private.has_agency_permission(agency_id, 'products.view')
  and exists (
    select 1
      from public.subscriptions s
      join public.plans p on p.id = s.plan_id
     where s.agency_id = booking_products.agency_id
       and s.status in ('active','trialing')
       and p.code in ('growth','pro')
  )
  and exists (
    select 1 from public.bookings b
     where b.id = booking_products.booking_id
       and b.agency_id = booking_products.agency_id
  )
);

drop policy if exists booking_products_insert on public.booking_products;
create policy booking_products_insert
on public.booking_products for insert to authenticated
with check (
  (
    app_private.has_agency_permission(agency_id, 'bookings.create')
    or app_private.has_agency_permission(agency_id, 'bookings.update')
  )
  and app_private.has_agency_permission(agency_id, 'products.view')
  and exists (
    select 1
      from public.subscriptions s
      join public.plans p on p.id = s.plan_id
     where s.agency_id = booking_products.agency_id
       and s.status in ('active','trialing')
       and p.code in ('growth','pro')
  )
  and exists (
    select 1 from public.bookings b
     where b.id = booking_products.booking_id
       and b.agency_id = booking_products.agency_id
  )
  and (
    product_id is null
    or exists (
      select 1 from public.agency_products p
       where p.id = booking_products.product_id
         and p.agency_id = booking_products.agency_id
    )
  )
);

drop policy if exists booking_products_update on public.booking_products;
create policy booking_products_update
on public.booking_products for update to authenticated
using (
  app_private.has_agency_permission(agency_id, 'bookings.update')
  and app_private.has_agency_permission(agency_id, 'products.view')
  and exists (
    select 1
      from public.subscriptions s
      join public.plans p on p.id = s.plan_id
     where s.agency_id = booking_products.agency_id
       and s.status in ('active','trialing')
       and p.code in ('growth','pro')
  )
)
with check (
  app_private.has_agency_permission(agency_id, 'bookings.update')
  and app_private.has_agency_permission(agency_id, 'products.view')
  and exists (
    select 1
      from public.subscriptions s
      join public.plans p on p.id = s.plan_id
     where s.agency_id = booking_products.agency_id
       and s.status in ('active','trialing')
       and p.code in ('growth','pro')
  )
  and exists (
    select 1 from public.bookings b
     where b.id = booking_products.booking_id
       and b.agency_id = booking_products.agency_id
  )
  and (
    product_id is null
    or exists (
      select 1 from public.agency_products p
       where p.id = booking_products.product_id
         and p.agency_id = booking_products.agency_id
    )
  )
);

drop policy if exists booking_products_delete on public.booking_products;
create policy booking_products_delete
on public.booking_products for delete to authenticated
using (
  app_private.has_agency_permission(agency_id, 'bookings.update')
  and app_private.has_agency_permission(agency_id, 'products.view')
  and exists (
    select 1
      from public.subscriptions s
      join public.plans p on p.id = s.plan_id
     where s.agency_id = booking_products.agency_id
       and s.status in ('active','trialing')
       and p.code in ('growth','pro')
  )
  and exists (
    select 1 from public.bookings b
     where b.id = booking_products.booking_id
       and b.agency_id = booking_products.agency_id
  )
);

-- The older table is no longer written by the application. Keep its policies tenant-safe
-- for existing rows and any older client still in circulation.
do $$
begin
  if to_regclass('public.booking_product_items') is not null then
    execute 'drop policy if exists booking_product_items_select on public.booking_product_items';
    execute $policy$
      create policy booking_product_items_select
      on public.booking_product_items for select to authenticated
      using (
        app_private.has_agency_permission(agency_id, 'bookings.view')
        and app_private.has_agency_permission(agency_id, 'products.view')
        and exists (
          select 1 from public.bookings b
           where b.id = booking_product_items.booking_id
             and b.agency_id = booking_product_items.agency_id
        )
      )
    $policy$;
    execute 'drop policy if exists booking_product_items_insert on public.booking_product_items';
    execute $policy$
      create policy booking_product_items_insert
      on public.booking_product_items for insert to authenticated
      with check (
        (
          app_private.has_agency_permission(agency_id, 'bookings.create')
          or app_private.has_agency_permission(agency_id, 'bookings.update')
        )
        and app_private.has_agency_permission(agency_id, 'products.view')
        and exists (
          select 1 from public.bookings b
           where b.id = booking_product_items.booking_id
             and b.agency_id = booking_product_items.agency_id
        )
        and (
          product_id is null
          or exists (
            select 1 from public.agency_products p
             where p.id = booking_product_items.product_id
               and p.agency_id = booking_product_items.agency_id
          )
        )
      )
    $policy$;
    execute 'drop policy if exists booking_product_items_update on public.booking_product_items';
    execute $policy$
      create policy booking_product_items_update
      on public.booking_product_items for update to authenticated
      using (
        app_private.has_agency_permission(agency_id, 'bookings.update')
        and app_private.has_agency_permission(agency_id, 'products.view')
      )
      with check (
        app_private.has_agency_permission(agency_id, 'bookings.update')
        and app_private.has_agency_permission(agency_id, 'products.view')
        and exists (
          select 1 from public.bookings b
           where b.id = booking_product_items.booking_id
             and b.agency_id = booking_product_items.agency_id
        )
      )
    $policy$;
    execute 'drop policy if exists booking_product_items_delete on public.booking_product_items';
    execute $policy$
      create policy booking_product_items_delete
      on public.booking_product_items for delete to authenticated
      using (
        app_private.has_agency_permission(agency_id, 'bookings.update')
        and app_private.has_agency_permission(agency_id, 'products.view')
        and exists (
          select 1 from public.bookings b
           where b.id = booking_product_items.booking_id
             and b.agency_id = booking_product_items.agency_id
        )
      )
    $policy$;
  end if;
end;
$$;

-- Backfill legacy booking metadata only when no canonical rows exist for that booking.
insert into public.booking_products (
  agency_id, booking_id, product_id, product_name, category, supplier,
  quantity, unit_price_minor, line_total_minor
)
select
  b.agency_id,
  b.id,
  case
    when coalesce(item->>'productId', item->>'id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     and exists (
       select 1 from public.agency_products p
        where p.id = (coalesce(item->>'productId', item->>'id'))::uuid
          and p.agency_id = b.agency_id
     )
    then (coalesce(item->>'productId', item->>'id'))::uuid
    else null
  end,
  left(coalesce(nullif(trim(item->>'name'), ''), 'Attached product'), 160),
  case
    when item->>'category' in ('Visa','Ticket','Hotel','Transport','Custom') then item->>'category'
    else 'Custom'
  end,
  nullif(trim(item->>'supplier'), ''),
  greatest(1, least(10000, coalesce(nullif(item->>'quantity','')::integer, 1))),
  greatest(1, round(coalesce(nullif(item->>'price','')::numeric, 0) * 100)::bigint),
  greatest(1, round(coalesce(nullif(item->>'price','')::numeric, 0) * 100)::bigint)
    * greatest(1, least(10000, coalesce(nullif(item->>'quantity','')::integer, 1)))
from public.bookings b
cross join lateral jsonb_array_elements(
  case
    when jsonb_typeof(b.metadata->'attachedProducts') = 'array'
    then b.metadata->'attachedProducts'
    else '[]'::jsonb
  end
) as item
where not exists (
  select 1 from public.booking_products bp where bp.booking_id = b.id
)
and coalesce(nullif(item->>'price','')::numeric, 0) > 0;
