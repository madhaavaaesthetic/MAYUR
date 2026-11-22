-- 053 · M7 patient portal & shop (PRD §6.15).
-- Family profiles (guardian acts for a ward), online booking + advance, self-reschedule links, portal
-- requests to reception, patient notifications, portal feedback. Shop is 054.

-- ───────────── Family: the active profile ─────────────
-- patient_family(patient_id = guardian, relative_patient_id = ward, is_guardian) is set by reception.
create table public.portal_active_profile (
  user_id     uuid primary key references auth.users (id),
  patient_id  uuid not null references public.patients (id),
  updated_at  timestamptz not null default now()
);
create index portal_active_profile_patient_idx on public.portal_active_profile (patient_id);
alter table public.portal_active_profile enable row level security;
revoke all on public.portal_active_profile from anon, authenticated;

/** The patient who signed in (never a family member). */
create or replace function app.portal_self_id()
returns uuid language sql stable security definer set search_path = '' as $$
  select p.id from public.patients p where p.portal_user_id = auth.uid() and p.is_active
$$;

/** The patient the portal is showing: the signed-in patient, or a ward they are guardian of. All portal RLS uses this. */
create or replace function app.patient_id()
returns uuid language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select a.patient_id from public.portal_active_profile a
       join public.patients me on me.portal_user_id = auth.uid() and me.is_active
       join public.patients w on w.id = a.patient_id and w.is_active
      where a.user_id = auth.uid()
        and (a.patient_id = me.id or exists (select 1 from public.patient_family f where f.patient_id = me.id and f.relative_patient_id = a.patient_id and f.is_guardian))),
    (select p.id from public.patients p where p.portal_user_id = auth.uid() and p.is_active))
$$;

create or replace function public.portal_profiles()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'self', app.portal_self_id(),
    'active', app.patient_id(),
    'profiles', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.full_name, 'code', p.code, 'relation', x.relation) order by x.ord, p.full_name)
      from (
        select app.portal_self_id() as id, 'self'::text as relation, 0 as ord
        union all
        select f.relative_patient_id, f.relation, 1 from public.patient_family f where f.patient_id = app.portal_self_id() and f.is_guardian
      ) x join public.patients p on p.id = x.id and p.is_active), '[]'::jsonb))
  where app.portal_self_id() is not null
$$;

create or replace function public.portal_switch_profile(p_patient uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_self uuid := app.portal_self_id();
begin
  if v_self is null then raise exception 'Please sign in again' using errcode = '42501'; end if;
  if p_patient <> v_self and not exists (select 1 from public.patient_family f where f.patient_id = v_self and f.relative_patient_id = p_patient and f.is_guardian) then
    raise exception 'You can''t open that profile' using errcode = '42501';
  end if;
  insert into public.portal_active_profile (user_id, patient_id) values (auth.uid(), p_patient)
  on conflict (user_id) do update set patient_id = excluded.patient_id, updated_at = now();
end;
$$;

-- ───────────── Booking settings ─────────────
alter table public.services add column portal_bookable boolean not null default false;
update public.services set portal_bookable = true where code = 'CONSULT';

insert into public.settings (business_id, branch_id, key, value)
select b.id, null, s.key, s.value from public.businesses b
cross join (values ('portal.reschedule_min_hours', '12'::jsonb), ('portal.cancel_min_hours', '12'::jsonb), ('portal.advance_paise', '0'::jsonb), ('shop.enabled', 'true'::jsonb)) s(key, value)
where not exists (select 1 from public.settings x where x.business_id = b.id and x.branch_id is null and x.key = s.key);

-- ───────────── Self-reschedule links (tokenised, for reminder emails / staff to share) ─────────────
create table public.appointment_links (
  id              uuid primary key default app.uuid7(),
  appointment_id  uuid not null references public.appointments (id),
  token_hash      text not null unique,
  expires_at      timestamptz not null,
  created_by      uuid references public.staff_profiles (id),
  created_at      timestamptz not null default now(),
  last_used_at    timestamptz
);
create index appointment_links_appt_idx on public.appointment_links (appointment_id);
create index appointment_links_created_by_idx on public.appointment_links (created_by);
alter table public.appointment_links enable row level security;
revoke all on public.appointment_links from anon, authenticated;

/** Staff: a link the patient can open without signing in to reschedule or cancel this visit. Returns the raw token once. */
create or replace function public.create_appointment_link(p_appointment uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  a public.appointments;
  v_token text := encode(extensions.gen_random_bytes(24), 'hex');
begin
  select * into a from public.appointments where id = p_appointment;
  if a.id is null or a.branch_id not in (select app.accessible_branch_ids()) or not app.has_perm('appointments', 'edit') then
    raise exception 'Appointment not found' using errcode = '42501';
  end if;
  if a.patient_id is null or a.status not in ('scheduled', 'confirmed') or a.starts_at < now() then
    raise exception 'Only an upcoming booked visit can be rescheduled by the patient' using errcode = '23514';
  end if;
  insert into public.appointment_links (appointment_id, token_hash, expires_at, created_by)
  values (a.id, encode(extensions.digest(v_token, 'sha256'), 'hex'), a.starts_at, app.staff_id());
  return v_token;
end;
$$;

-- ───────────── Payments tied to a booking or an order ─────────────
alter table public.payment_links
  add column appointment_id uuid references public.appointments (id),
  add column shop_order_id uuid;
create index payment_links_appointment_idx on public.payment_links (appointment_id);
create index payment_links_shop_order_idx on public.payment_links (shop_order_id);

-- ───────────── Portal requests → a front-desk task ─────────────
create or replace function public.portal_request(p_kind text, p_text text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  p public.patients;
  v_id uuid;
  v_title text;
begin
  select * into p from public.patients where id = app.patient_id();
  if p.id is null then raise exception 'Please sign in again' using errcode = '42501'; end if;
  if length(trim(coalesce(p_text, ''))) < 3 then raise exception 'Tell us a little more' using errcode = '23514'; end if;
  if (select count(*) from public.care_tasks where patient_id = p.id and created_by is null and created_at > now() - interval '1 day' and title like 'Portal:%') >= 5 then
    raise exception 'You have sent several requests today; the clinic will call you' using errcode = '23514';
  end if;
  v_title := 'Portal: ' || case p_kind when 'family' then 'add a family member' when 'profile' then 'update my details' when 'callback' then 'please call me' else 'request' end || ' — ' || p.full_name;
  insert into public.care_tasks (business_id, branch_id, patient_id, kind, title, instructions, details, priority, due_at, assigned_role)
  values (p.business_id, p.registered_branch_id, p.id, 'follow_up', left(v_title, 200), left(trim(p_text), 1000), jsonb_build_object('source', 'portal', 'kind', p_kind),
    'normal', now() + interval '1 day', 'front_desk')
  returning id into v_id;
  perform app.notify_staff(app.staff_in_role(p.registered_branch_id, 'front_desk'), 'task', v_title, left(trim(p_text), 140), '/tasks/' || v_id);
  return v_id;
end;
$$;

-- ───────────── Patient notifications (portal bell) ─────────────
create table public.patient_notifications (
  id          uuid primary key default app.uuid7(),
  patient_id  uuid not null references public.patients (id),
  title       text not null,
  body        text,
  link        text,
  created_at  timestamptz not null default now(),
  read_at     timestamptz
);
create index patient_notifications_patient_idx on public.patient_notifications (patient_id, created_at desc);
alter table public.patient_notifications enable row level security;
revoke all on public.patient_notifications from anon, authenticated;
grant select, update (read_at) on public.patient_notifications to authenticated;
create policy patient_notifications_select on public.patient_notifications for select to authenticated using (patient_id = (select app.patient_id()));
create policy patient_notifications_update on public.patient_notifications for update to authenticated using (patient_id = (select app.patient_id())) with check (patient_id = (select app.patient_id()));

create or replace function app.notify_patient(p_patient uuid, p_title text, p_body text, p_link text)
returns void language sql security definer set search_path = '' as $$
  insert into public.patient_notifications (patient_id, title, body, link)
  select p_patient, left(p_title, 160), left(p_body, 400), p_link where p_patient is not null
$$;

create or replace function app.appointments_patient_notify()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_when text;
  v_branch text;
begin
  if new.patient_id is null or new.status in ('draft', 'tentative') then return null; end if;
  select b.name, to_char(new.starts_at at time zone b.timezone, 'Dy DD Mon, HH12:MI AM') into v_branch, v_when from public.branches b where b.id = new.branch_id;
  if tg_op = 'INSERT' then
    perform app.notify_patient(new.patient_id, 'Appointment booked · ' || v_when, v_branch || coalesce(' · ref ' || new.ref, ''), '/p/visits');
  elsif new.status is distinct from old.status then
    if new.status = 'confirmed' then perform app.notify_patient(new.patient_id, 'Appointment confirmed · ' || v_when, v_branch, '/p/visits');
    elsif new.status = 'cancelled' then perform app.notify_patient(new.patient_id, 'Appointment cancelled · ' || v_when, coalesce(new.cancellation_reason, v_branch), '/p/visits');
    elsif new.status = 'completed' then perform app.notify_patient(new.patient_id, 'Thank you for visiting ' || v_branch, 'Tell us how your visit went.', '/p/visits?rate=' || new.id);
    end if;
  elsif (new.starts_at, new.ends_at) is distinct from (old.starts_at, old.ends_at) then
    perform app.notify_patient(new.patient_id, 'Appointment moved to ' || v_when, v_branch, '/p/visits');
  end if;
  return null;
end;
$$;
create trigger appointments_patient_notify after insert or update on public.appointments for each row execute function app.appointments_patient_notify();

create or replace function app.invoices_patient_notify()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform app.notify_patient(new.patient_id, 'New bill ' || new.number || ' · ₹' || to_char(new.total_paise / 100.0, 'FM99,99,99,990.00'),
    case when new.balance_paise > 0 then 'Due: ₹' || to_char(new.balance_paise / 100.0, 'FM99,99,99,990.00') else 'Paid' end, '/p/bills');
  return null;
end;
$$;
create trigger invoices_patient_notify after insert on public.invoices for each row execute function app.invoices_patient_notify();

create or replace function app.prescriptions_patient_notify()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.patient_visible and (tg_op = 'INSERT' or not old.patient_visible) then
    perform app.notify_patient(new.patient_id, 'Your prescription is ready', 'Open it to view or print.', '/p/rx/' || new.id);
  end if;
  return null;
end;
$$;
create trigger prescriptions_patient_notify after insert or update of patient_visible on public.prescriptions for each row execute function app.prescriptions_patient_notify();

-- ───────────── Portal feedback ─────────────
create policy patient_feedback_portal_insert on public.patient_feedback for insert to authenticated
  with check (
    source = 'portal' and collected_by is null and patient_id = (select app.patient_id())
    and appointment_id is not null
    and exists (select 1 from public.appointments a where a.id = appointment_id and a.patient_id = patient_feedback.patient_id and a.status = 'completed'
                and a.branch_id = patient_feedback.branch_id and a.business_id = patient_feedback.business_id));

revoke all on function public.portal_profiles(), public.portal_switch_profile(uuid), public.create_appointment_link(uuid), public.portal_request(text, text) from public, anon;
grant execute on function public.portal_profiles(), public.portal_switch_profile(uuid), public.create_appointment_link(uuid), public.portal_request(text, text) to authenticated;
revoke all on function app.portal_self_id(), app.notify_patient(uuid, text, text, text), app.appointments_patient_notify(), app.invoices_patient_notify(), app.prescriptions_patient_notify() from public, anon;
grant execute on function app.portal_self_id() to authenticated, service_role;
