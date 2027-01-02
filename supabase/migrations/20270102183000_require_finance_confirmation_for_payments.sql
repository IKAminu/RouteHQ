insert into public.permissions (code, module, action, description)
values (
  'payments.confirm',
  'payments',
  'confirm',
  'Confirm recorded payments. Requires an owner or finance-authorised agency member and a verified two-step session.'
)
on conflict (code) do update
set module = excluded.module,
    action = excluded.action,
    description = excluded.description;

insert into public.role_permissions (role_id, permission_code)
select r.id, 'payments.confirm'
from public.roles r
where r.code in ('agency_owner', 'finance_officer')
on conflict (role_id, permission_code) do nothing;

create or replace function public.guard_confirmed_agency_payment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking_total bigint;
  v_confirmed_total bigint;
begin
  if new.status <> 'confirmed' then
    return new;
  end if;

  if tg_op = 'UPDATE'
     and old.status = 'confirmed'
     and old.amount_minor = new.amount_minor
     and old.booking_id is not distinct from new.booking_id then
    return new;
  end if;

  if (select auth.uid()) is null
     or coalesce((select auth.jwt()->>'aal'), '') <> 'aal2' then
    raise exception 'A verified two-step session is required to confirm a payment'
      using errcode = '42501';
  end if;

  if not app_private.has_agency_permission(new.agency_id, 'payments.confirm') then
    raise exception 'Only an agency owner or finance-authorised member can confirm payments'
      using errcode = '42501';
  end if;

  if new.booking_id is not null then
    select b.total_amount_minor
      into v_booking_total
      from public.bookings b
     where b.id = new.booking_id
       and b.agency_id = new.agency_id
     for update;

    if not found then
      raise exception 'The linked booking was not found in this agency'
        using errcode = '23503';
    end if;

    select coalesce(sum(p.amount_minor), 0)
      into v_confirmed_total
      from public.payments p
     where p.agency_id = new.agency_id
       and p.booking_id = new.booking_id
       and p.status = 'confirmed'
       and p.id <> new.id;

    if v_confirmed_total + new.amount_minor > v_booking_total then
      raise exception 'Confirming this payment would exceed the booking balance'
        using errcode = '23514';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists guard_confirmed_agency_payment on public.payments;
create trigger guard_confirmed_agency_payment
before insert or update of status, amount_minor, booking_id
on public.payments
for each row
execute function public.guard_confirmed_agency_payment();

create or replace function public.transition_agency_payment(_payment_id uuid, _status text, _reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payment public.payments%rowtype;
  v_next text := lower(trim(coalesce(_status,'')));
  v_required_permission text;
begin
  if (select auth.uid()) is null
     or coalesce((select auth.jwt()->>'aal'),'') <> 'aal2' then
    raise exception 'A verified two-step session is required'
      using errcode = '42501';
  end if;

  if v_next not in ('pending','confirmed','failed','reversed') then
    raise exception 'Unsupported payment status' using errcode = '22023';
  end if;

  if v_next = 'reversed' then
    perform public.reverse_agency_payment(
      _payment_id,
      coalesce(nullif(trim(_reason),''),'Reversed by agency operator')
    );
    return;
  end if;

  v_required_permission := case
    when v_next = 'confirmed' then 'payments.confirm'
    else 'payments.record'
  end;

  select *
    into v_payment
    from public.payments
   where id = _payment_id
     and app_private.has_agency_permission(agency_id, v_required_permission)
   for update;

  if not found then
    raise exception 'Payment not found or permission denied' using errcode = '42501';
  end if;

  if v_payment.status = v_next then
    return;
  end if;

  if v_payment.status <> 'pending'
     or v_next not in ('confirmed','failed') then
    raise exception 'Only pending payments can be confirmed or marked failed'
      using errcode = '22023';
  end if;

  update public.payments
     set status = v_next
   where id = v_payment.id;
end;
$$;

revoke all on function public.guard_confirmed_agency_payment() from public, anon;
revoke all on function public.transition_agency_payment(uuid,text,text) from public, anon;
grant execute on function public.transition_agency_payment(uuid,text,text) to authenticated;
