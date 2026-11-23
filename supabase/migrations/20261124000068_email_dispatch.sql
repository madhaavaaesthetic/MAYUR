-- Email for notifications (client request 24 Nov 2026).
-- Every in-app notification is also the email queue: patients get all of theirs (bookings, changes, bills,
-- prescriptions, shop orders, EMI reminders) from "Madhaav Aesthetic <no-reply@madhaavaaesthetic.com>";
-- staff get task alerts and payslip / salary notices from "MAYUR <no-reply@mayur360.com>".
-- On insert, a statement trigger asks the app (https://mayur360.com/api/cron/emails) to send now via pg_net;
-- a 5-minute pg_cron sweep retries failures. The shared secret lives only in Vault: the app checks it by
-- calling public.verify_email_dispatch_token with the service key, so it never has to be stored on the Worker.

create extension if not exists pg_net with schema extensions;

alter table public.patient_notifications
  add column if not exists email_status text check (email_status in ('sending', 'sent', 'failed', 'no_address', 'skipped')),
  add column if not exists email_attempts smallint not null default 0,
  add column if not exists emailed_at timestamptz;
alter table public.staff_notifications
  add column if not exists email_status text check (email_status in ('sending', 'sent', 'failed', 'no_address', 'skipped')),
  add column if not exists email_attempts smallint not null default 0,
  add column if not exists emailed_at timestamptz;
create index if not exists patient_notifications_email_queue on public.patient_notifications (created_at) where emailed_at is null;
create index if not exists staff_notifications_email_queue on public.staff_notifications (created_at) where emailed_at is null;

-- Notifications created before email existed are not sent retroactively.
update public.patient_notifications set email_status = 'skipped', emailed_at = now() where emailed_at is null;
update public.staff_notifications set email_status = 'skipped', emailed_at = now() where emailed_at is null;

-- Shared secret (random, generated here, never printed).
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'mayur_email_dispatch_token') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'mayur_email_dispatch_token', 'Bearer token pg_net sends to /api/cron/emails');
  end if;
end $$;

-- The app asks the database whether a presented token is right (service key only).
create or replace function public.verify_email_dispatch_token(p_token text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(length(p_token) = 64 and p_token = (select decrypted_secret from vault.decrypted_secrets where name = 'mayur_email_dispatch_token'), false);
$$;
revoke all on function public.verify_email_dispatch_token(text) from public, anon, authenticated;
grant execute on function public.verify_email_dispatch_token(text) to service_role;

-- Claim a batch to send (skip rows another run is already handling). Service key only.
create or replace function public.claim_email_batch(p_limit integer default 25)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare v_pat jsonb; v_staff jsonb;
begin
  with c as (
    select n.id from public.patient_notifications n
     where n.emailed_at is null and n.created_at > now() - interval '3 days'
       and (n.email_status is null or (n.email_status = 'failed' and n.email_attempts < 3) or (n.email_status = 'sending' and n.email_attempts < 3 and n.created_at < now() - interval '10 minutes'))
     order by n.created_at limit least(greatest(p_limit, 1), 50) for update skip locked),
  u as (update public.patient_notifications n set email_status = 'sending', email_attempts = n.email_attempts + 1 from c where n.id = c.id returning n.*)
  select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'title', u.title, 'body', u.body, 'link', u.link, 'created_at', u.created_at,
           'to', p.email, 'name', p.full_name,
           'branch', b.name, 'branch_email', b.email, 'branch_phone', b.phone)), '[]'::jsonb)
    into v_pat
    from u join public.patients p on p.id = u.patient_id left join public.branches b on b.id = p.registered_branch_id;

  with c as (
    select n.id from public.staff_notifications n
     where n.emailed_at is null and n.created_at > now() - interval '3 days'
       and (n.email_status is null or (n.email_status = 'failed' and n.email_attempts < 3) or (n.email_status = 'sending' and n.email_attempts < 3 and n.created_at < now() - interval '10 minutes'))
     order by n.created_at limit least(greatest(p_limit, 1), 50) for update skip locked),
  u as (update public.staff_notifications n set email_status = 'sending', email_attempts = n.email_attempts + 1 from c where n.id = c.id returning n.*)
  select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'kind', u.kind, 'title', u.title, 'body', u.body, 'link', u.link, 'created_at', u.created_at,
           'to', s.email, 'name', s.full_name, 'active', s.is_active)), '[]'::jsonb)
    into v_staff
    from u join public.staff_profiles s on s.id = u.recipient_staff_id;

  return jsonb_build_object('patients', v_pat, 'staff', v_staff);
end;
$$;
revoke all on function public.claim_email_batch(integer) from public, anon, authenticated;
grant execute on function public.claim_email_batch(integer) to service_role;

-- Record the outcome. Service key only.
create or replace function public.mark_email_result(p_table text, p_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_status not in ('sent', 'failed', 'no_address', 'skipped') then raise exception 'bad status'; end if;
  if p_table = 'patient' then
    update public.patient_notifications set email_status = p_status, emailed_at = case when p_status = 'failed' then null else now() end where id = p_id;
  elsif p_table = 'staff' then
    update public.staff_notifications set email_status = p_status, emailed_at = case when p_status = 'failed' then null else now() end where id = p_id;
  else
    raise exception 'bad table';
  end if;
end;
$$;
revoke all on function public.mark_email_result(text, uuid, text) from public, anon, authenticated;
grant execute on function public.mark_email_result(text, uuid, text) to service_role;

-- Ask the app to send now (asynchronous; never blocks or fails the insert).
create or replace function app.kick_email_dispatch()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare v_token text;
begin
  select decrypted_secret into v_token from vault.decrypted_secrets where name = 'mayur_email_dispatch_token';
  if v_token is not null then
    perform net.http_post(
      url := 'https://mayur360.com/api/cron/emails',
      headers := jsonb_build_object('Authorization', 'Bearer ' || v_token, 'Content-Type', 'application/json'),
      body := '{}'::jsonb,
      timeout_milliseconds := 10000);
  end if;
  return null;
exception when others then
  return null; -- email is best-effort; the 5-minute sweep catches anything missed
end;
$$;
revoke all on function app.kick_email_dispatch() from public, anon, authenticated;

drop trigger if exists patient_notifications_email on public.patient_notifications;
create trigger patient_notifications_email after insert on public.patient_notifications
  for each statement execute function app.kick_email_dispatch();
drop trigger if exists staff_notifications_email on public.staff_notifications;
create trigger staff_notifications_email after insert on public.staff_notifications
  for each statement execute function app.kick_email_dispatch();

-- Retry sweep.
select cron.unschedule('mayur-email-sweep') where exists (select 1 from cron.job where jobname = 'mayur-email-sweep');
select cron.schedule('mayur-email-sweep', '*/5 * * * *', $$
  select net.http_post(
    url := 'https://mayur360.com/api/cron/emails',
    headers := jsonb_build_object('Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'mayur_email_dispatch_token'), 'Content-Type', 'application/json'),
    body := '{}'::jsonb,
    timeout_milliseconds := 20000)
  where exists (select 1 from public.patient_notifications where emailed_at is null and created_at > now() - interval '3 days')
     or exists (select 1 from public.staff_notifications where emailed_at is null and created_at > now() - interval '3 days');
$$);
