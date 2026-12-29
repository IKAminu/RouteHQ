-- Require explicit platform-admin permission before a rejected applicant can reapply.
-- Keep plan selection under administrator control at approval time.

alter table public.agency_applications
  add column if not exists reapply_allowed boolean not null default false,
  add column if not exists approved_plan_code text;

alter table public.agency_applications
  drop constraint if exists agency_applications_approved_plan_code_check;
alter table public.agency_applications
  add constraint agency_applications_approved_plan_code_check
  check (approved_plan_code is null or approved_plan_code in ('basic','growth','pro'));

create or replace function app_private.enforce_agency_application_reapply_policy()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_previous_id uuid;
  v_previous_status text;
  v_reapply_allowed boolean;
begin
  if new.applicant_user_id is null then
    raise exception 'A signed-in applicant is required' using errcode='42501';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(new.applicant_user_id::text, 0)
  );

  select id, status, reapply_allowed
    into v_previous_id, v_previous_status, v_reapply_allowed
  from public.agency_applications
  where applicant_user_id = new.applicant_user_id
  order by submitted_at desc, created_at desc
  limit 1
  for update;

  if found then
    if v_previous_status <> 'rejected' or not v_reapply_allowed then
      raise exception 'You already have an application or your previous application was rejected. Contact RouteHQ to request permission to reapply.'
        using errcode='42501';
    end if;

    update public.agency_applications
      set reapply_allowed = false, updated_at = now()
    where id = v_previous_id;
  end if;

  return new;
end;
$$;

revoke all on function app_private.enforce_agency_application_reapply_policy() from public, anon, authenticated;

drop trigger if exists enforce_agency_application_reapply_policy on public.agency_applications;
create trigger enforce_agency_application_reapply_policy
before insert on public.agency_applications
for each row execute function app_private.enforce_agency_application_reapply_policy();

-- Replace the old approval signature so callers must supply the plan being granted.
drop function if exists public.approve_agency_application(uuid, text);
drop function if exists app_private.approve_agency_application(uuid, text);

create function app_private.approve_agency_application(
  _application_id uuid,
  _slug text,
  _plan_code text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_app public.agency_applications%rowtype;
  v_agency_id uuid;
  v_owner_role uuid;
  v_plan_id uuid;
begin
  if (select auth.uid()) is null or not (select app_private.is_platform_admin()) then
    raise exception 'Platform administrator access required' using errcode='42501';
  end if;

  select * into v_app
  from public.agency_applications
  where id = _application_id
  for update;

  if not found then raise exception 'Application not found'; end if;
  if v_app.status not in ('pending','under_review') then
    raise exception 'Only pending applications can be approved';
  end if;

  if _slug !~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' or length(_slug) < 3 or length(_slug) > 48 then
    raise exception 'Agency slug must be 3-48 lowercase letters, numbers or hyphens';
  end if;

  if _plan_code not in ('basic','growth','pro') then
    raise exception 'Select a valid subscription plan';
  end if;

  if exists(select 1 from public.agencies where slug = _slug) then
    raise exception 'That agency URL is already in use';
  end if;

  select id into v_owner_role from public.roles
  where code = 'agency_owner' and agency_id is null and is_system and is_owner_role;
  if v_owner_role is null then raise exception 'System owner role is missing'; end if;

  select id into v_plan_id from public.plans
  where code = _plan_code and is_active;
  if v_plan_id is null then raise exception 'Selected plan is unavailable'; end if;

  insert into public.agencies(name,slug,legal_name,registration_number,email,phone,country_code,status,approved_at,approved_by)
  values(v_app.agency_name,_slug,v_app.legal_name,v_app.registration_number,v_app.email,v_app.phone,v_app.country_code,'active',now(),auth.uid())
  returning id into v_agency_id;

  insert into public.agency_memberships(agency_id,user_id,role_id,status,is_owner,joined_at)
  values(v_agency_id,v_app.applicant_user_id,v_owner_role,'active',true,now());

  insert into public.subscriptions(agency_id,plan_id,status,currency_code,billing_interval)
  values(v_agency_id,v_plan_id,'pending','NGN','month');

  insert into public.agency_entitlements(agency_id,feature_code,enabled,limit_value,source)
  select v_agency_id, key, value::boolean, null, 'plan'
  from public.plans p, lateral jsonb_each_text(p.features)
  where p.id = v_plan_id
  on conflict(agency_id,feature_code) do update
    set enabled = excluded.enabled, source = 'plan', updated_at = now();

  update public.agency_applications
  set status = 'approved',
      agency_id = v_agency_id,
      approved_plan_code = _plan_code,
      reapply_allowed = false,
      reviewed_by = auth.uid(),
      reviewed_at = now(),
      updated_at = now()
  where id = _application_id;

  insert into public.platform_audit_logs(actor_user_id,action,entity_type,entity_id,details)
  values(auth.uid(),'agency.application.approved','agency',v_agency_id,
    jsonb_build_object(
      'application_id',_application_id,
      'requested_plan_code',v_app.requested_plan_code,
      'approved_plan_code',_plan_code
    ));

  return v_agency_id;
end;
$$;

revoke all on function app_private.approve_agency_application(uuid,text,text) from public, anon;
grant execute on function app_private.approve_agency_application(uuid,text,text) to authenticated;

create function public.approve_agency_application(
  _application_id uuid,
  _slug text,
  _plan_code text
)
returns uuid
language sql
security invoker
set search_path = ''
as $$
  select app_private.approve_agency_application(_application_id,_slug,_plan_code);
$$;
revoke all on function public.approve_agency_application(uuid,text,text) from public, anon;
grant execute on function public.approve_agency_application(uuid,text,text) to authenticated;

-- A platform administrator can explicitly allow or revoke one reapplication.
create or replace function app_private.set_agency_application_reapply_permission(
  _application_id uuid,
  _allowed boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_app public.agency_applications%rowtype;
begin
  if (select auth.uid()) is null or not (select app_private.is_platform_admin()) then
    raise exception 'Platform administrator access required' using errcode='42501';
  end if;

  select * into v_app
  from public.agency_applications
  where id = _application_id
  for update;

  if not found then raise exception 'Application not found'; end if;
  if v_app.status <> 'rejected' then
    raise exception 'Reapplication permission can only be changed for rejected applications';
  end if;

  update public.agency_applications
  set reapply_allowed = _allowed, updated_at = now()
  where id = _application_id;

  insert into public.platform_audit_logs(actor_user_id,action,entity_type,entity_id,details)
  values(
    auth.uid(),
    case when _allowed then 'agency.application.reapply_allowed' else 'agency.application.reapply_revoked' end,
    'agency_application',
    _application_id,
    jsonb_build_object('applicant_user_id',v_app.applicant_user_id,'allowed',_allowed)
  );
end;
$$;
revoke all on function app_private.set_agency_application_reapply_permission(uuid,boolean) from public, anon;
grant execute on function app_private.set_agency_application_reapply_permission(uuid,boolean) to authenticated;

create or replace function public.set_agency_application_reapply_permission(
  _application_id uuid,
  _allowed boolean
)
returns void
language sql
security invoker
set search_path = ''
as $$
  select app_private.set_agency_application_reapply_permission(_application_id,_allowed);
$$;
revoke all on function public.set_agency_application_reapply_permission(uuid,boolean) from public, anon;
grant execute on function public.set_agency_application_reapply_permission(uuid,boolean) to authenticated;

comment on column public.agency_applications.reapply_allowed is
'Platform-admin-controlled, one-time permission for this rejected applicant to submit another application.';
comment on column public.agency_applications.approved_plan_code is
'The plan assigned by the platform administrator at approval; may differ from the requested plan.';
