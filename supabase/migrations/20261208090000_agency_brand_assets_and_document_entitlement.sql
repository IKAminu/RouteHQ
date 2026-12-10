-- Agency logo storage and branded document entitlement.
-- Generated PDFs are intentionally browser-only and are never stored by RouteHQ.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'routehq-brand-assets',
  'routehq-brand-assets',
  false,
  2097152,
  array['image/svg+xml','image/png','image/jpeg','image/webp']
)
on conflict (id) do update set
  public = false,
  file_size_limit = 2097152,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "agency members read brand assets" on storage.objects;
create policy "agency members read brand assets"
on storage.objects for select to authenticated
using (
  bucket_id = 'routehq-brand-assets'
  and (storage.foldername(name))[1] ~* '^[0-9a-f-]{36}$'
  and (select app_private.has_agency_permission(((storage.foldername(name))[1])::uuid, 'agency_settings.view'))
);

drop policy if exists "agency managers upload brand assets" on storage.objects;
create policy "agency managers upload brand assets"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'routehq-brand-assets'
  and (storage.foldername(name))[1] ~* '^[0-9a-f-]{36}$'
  and (select app_private.has_agency_permission(((storage.foldername(name))[1])::uuid, 'agency_settings.manage'))
);

drop policy if exists "agency managers replace brand assets" on storage.objects;
create policy "agency managers replace brand assets"
on storage.objects for update to authenticated
using (
  bucket_id = 'routehq-brand-assets'
  and (storage.foldername(name))[1] ~* '^[0-9a-f-]{36}$'
  and (select app_private.has_agency_permission(((storage.foldername(name))[1])::uuid, 'agency_settings.manage'))
)
with check (
  bucket_id = 'routehq-brand-assets'
  and (storage.foldername(name))[1] ~* '^[0-9a-f-]{36}$'
  and (select app_private.has_agency_permission(((storage.foldername(name))[1])::uuid, 'agency_settings.manage'))
);

drop policy if exists "agency managers delete brand assets" on storage.objects;
create policy "agency managers delete brand assets"
on storage.objects for delete to authenticated
using (
  bucket_id = 'routehq-brand-assets'
  and (storage.foldername(name))[1] ~* '^[0-9a-f-]{36}$'
  and (select app_private.has_agency_permission(((storage.foldername(name))[1])::uuid, 'agency_settings.manage'))
);

update public.plans
set features = coalesce(features, '{}'::jsonb) || jsonb_build_object('branded_documents', (code in ('growth','pro')))
where code in ('basic','growth','pro');

-- Permit uploaded airline and supplier confirmations to belong directly to a booking.
alter table public.documents drop constraint if exists documents_upload_owner_check;
alter table public.documents add constraint documents_upload_owner_check check (num_nonnulls(traveller_id,payment_id,booking_id)=1 and customer_id is null);
