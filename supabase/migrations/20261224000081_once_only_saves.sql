-- Saves happen once, even when the same request arrives twice (a second click while a slow save is still
-- running, the browser re-sending a request, two people registering the same walk-in).
--
-- 1. app.submissions + claim/finish/release_submission: every create action claims a key before it runs. A
--    repeat with the same key (same form, same content) gets the first result back instead of running again;
--    the same content from another tab while the first save is still running waits for it.
-- 2. Appointments: the same patient can't be booked twice for the same thing at the same time, and a walk-in
--    can't be registered for a patient who already has that kind of visit today at the clinic.
-- 3. create_invoice: the same bill (same patient, visit, lines and total) saved again within minutes is
--    refused, and the app opens the one already saved.
-- 4. Cancelling a visit (or marking it no-show) cancels its open procedure task; undoing a no-show reopens it.

-- ───────── 1. Once-only submissions ─────────

create table if not exists app.submissions (
  key          text primary key,
  user_id      uuid not null,
  scope        text not null,
  fingerprint  text not null,
  state        text not null default 'pending' check (state in ('pending', 'done')),
  result       jsonb,
  started_at   timestamptz not null default now(),
  finished_at  timestamptz
);
create index if not exists submissions_lookup_idx on app.submissions (user_id, scope, fingerprint, started_at desc);
create index if not exists submissions_age_idx on app.submissions (user_id, started_at);
alter table app.submissions enable row level security;
revoke all on app.submissions from public;

-- Returns {state: new|pending|done, key, result?}. "new": the caller runs the action and then calls
-- finish_submission (worked) or release_submission (failed, so a retry runs again).
create or replace function public.claim_submission(p_key text, p_scope text, p_fingerprint text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  s app.submissions;
begin
  if v_user is null then raise exception 'Not signed in' using errcode = '42501'; end if;
  if length(p_key) > 100 or length(p_scope) > 60 or length(p_fingerprint) > 100 then
    raise exception 'Bad submission key' using errcode = '22023';
  end if;
  -- One claim at a time for the same person and content, so two copies can't both start.
  perform pg_advisory_xact_lock(hashtextextended('submission:' || v_user::text || ':' || p_scope || ':' || p_fingerprint, 0));

  select * into s from app.submissions where key = p_key;
  if s.key is not null and s.user_id <> v_user then raise exception 'Bad submission key' using errcode = '22023'; end if;
  if s.key is null then
    -- Same content from another tab or a reloaded form: still running, or finished seconds ago.
    select * into s from app.submissions
     where user_id = v_user and scope = p_scope and fingerprint = p_fingerprint
       and ((state = 'pending' and started_at > now() - interval '3 minutes')
         or (state = 'done' and finished_at > now() - interval '30 seconds'))
     order by started_at desc
     limit 1;
  end if;

  if s.key is not null then
    if s.state = 'done' then return jsonb_build_object('state', 'done', 'key', s.key, 'result', s.result); end if;
    if s.started_at > now() - interval '3 minutes' then return jsonb_build_object('state', 'pending', 'key', s.key); end if;
    -- The request that held this key never finished (timed out): this one takes over.
    update app.submissions set started_at = now() where key = s.key;
    return jsonb_build_object('state', 'new', 'key', s.key);
  end if;

  delete from app.submissions where user_id = v_user and started_at < now() - interval '2 days';
  insert into app.submissions (key, user_id, scope, fingerprint) values (p_key, v_user, p_scope, p_fingerprint);
  return jsonb_build_object('state', 'new', 'key', p_key);
end;
$$;

create or replace function public.finish_submission(p_key text, p_result jsonb)
returns void language sql security definer set search_path = '' as $$
  update app.submissions set state = 'done', result = p_result, finished_at = now()
   where key = p_key and user_id = auth.uid();
$$;

create or replace function public.release_submission(p_key text)
returns void language sql security definer set search_path = '' as $$
  delete from app.submissions where key = p_key and user_id = auth.uid() and state = 'pending';
$$;

revoke execute on function public.claim_submission(text, text, text) from public, anon;
revoke execute on function public.finish_submission(text, jsonb) from public, anon;
revoke execute on function public.release_submission(text) from public, anon;
grant execute on function public.claim_submission(text, text, text) to authenticated;
grant execute on function public.finish_submission(text, jsonb) to authenticated;
grant execute on function public.release_submission(text) to authenticated;

-- ───────── 2. No duplicate appointments ─────────

create or replace function app.appointments_no_duplicate()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_ref text;
  v_day date;
begin
  if new.patient_id is null or new.status in ('draft', 'cancelled', 'no_show') then return new; end if;
  -- Two bookings for the same patient at once (two staff, two tabs) are checked one after the other.
  perform pg_advisory_xact_lock(hashtextextended('appointment:' || new.patient_id::text, 0));

  select a.ref into v_ref from public.appointments a
   where a.patient_id = new.patient_id and a.branch_id = new.branch_id and a.type = new.type
     and a.starts_at = new.starts_at and a.staff_id is not distinct from new.staff_id
     and a.status not in ('draft', 'cancelled', 'no_show')
   limit 1;
  if v_ref is not null then
    raise exception 'This patient is already booked for this at that time (%). Open that booking instead of booking again.', v_ref
      using errcode = '23505', hint = 'duplicate_appointment';
  end if;

  if new.source = 'walk_in' then
    v_day := app.branch_date(new.branch_id, new.starts_at);
    select a.ref into v_ref from public.appointments a
     where a.patient_id = new.patient_id and a.branch_id = new.branch_id and a.type = new.type
       and a.status in ('scheduled', 'confirmed', 'checked_in', 'engaged')
       and a.starts_at >= new.starts_at - interval '1 day' and a.starts_at <= new.starts_at + interval '1 day'
       and app.branch_date(a.branch_id, a.starts_at) = v_day
     limit 1;
    if v_ref is not null then
      raise exception 'This patient already has a % today (%). Check that visit in instead of registering a new walk-in.', new.type, v_ref
        using errcode = '23505', hint = 'duplicate_appointment';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists appointments_no_duplicate on public.appointments;
create trigger appointments_no_duplicate before insert on public.appointments
  for each row execute function app.appointments_no_duplicate();

-- ───────── 3. The same bill isn't saved twice ─────────

create or replace function public.create_invoice(p_header jsonb, p_items jsonb)
 returns uuid
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_branch uuid := (p_header->>'branch_id')::uuid;
  v_patient uuid := (p_header->>'patient_id')::uuid;
  v_appointment uuid := (p_header->>'appointment_id')::uuid;
  v_type text := coalesce(p_header->>'type', 'tax');
  v_date date := coalesce((p_header->>'invoice_date')::date, app.branch_date(v_branch, now()));
  v_staff uuid := app.billing_gate(v_branch, 'create');
  v_business uuid;
  v_id uuid;
  v_item jsonb;
  v_sort smallint := 0;
  v_lines text;
  v_dup public.invoices;
  s record;
begin
  select business_id into v_business from public.branches where id = v_branch and is_active;
  if v_business is null then raise exception 'Unknown branch'; end if;
  if not exists (select 1 from public.patients where id = v_patient and business_id = v_business) then
    raise exception 'Patient not found in this business';
  elsif app.staff_id() is not null and not app.patient_visible(v_patient) then
    raise exception 'This patient isn''t shared with your branch' using errcode = '42501';
  end if;
  if p_header->>'salesperson_id' is not null and not exists (
    select 1 from public.staff_profiles where id = (p_header->>'salesperson_id')::uuid and business_id = v_business) then
    raise exception 'Unknown salesperson';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'An invoice needs at least one line' using errcode = '23514';
  end if;
  if jsonb_array_length(p_items) > 200 then raise exception 'Too many lines'; end if;
  if v_date > app.branch_date(v_branch, now()) then
    raise exception 'Invoice date can''t be in the future' using errcode = '23514';
  end if;
  if app.day_closed(v_branch, v_date) and not app.is_super_admin() then
    raise exception 'That day is closed; ask a super admin' using errcode = '23514';
  end if;

  -- Same patient, same visit, same lines and total, saved minutes ago: it's the same bill again.
  perform pg_advisory_xact_lock(hashtextextended('invoice:' || v_patient::text, 0));
  select string_agg(l, '|' order by l) into v_lines from (
    select coalesce(x->>'ref_id', lower(trim(x->>'description'))) || ':' || trim_scale((x->>'qty')::numeric)::text || ':' || (x->>'total_paise') as l
      from jsonb_array_elements(p_items) x) q;
  select i.* into v_dup from public.invoices i
   where i.patient_id = v_patient and i.branch_id = v_branch and i.status <> 'void'
     and i.appointment_id is not distinct from v_appointment
     and i.total_paise = (p_header->>'total_paise')::bigint
     and i.created_at > now() - case when v_appointment is null then interval '3 minutes' else interval '15 minutes' end
     and (select string_agg(l, '|' order by l) from (
            select coalesce(it.ref_id::text, lower(trim(it.description))) || ':' || trim_scale(it.qty)::text || ':' || it.total_paise::text as l
              from public.invoice_items it where it.invoice_id = i.id) q) = v_lines
   order by i.created_at desc
   limit 1;
  if v_dup.id is not null then
    raise exception 'This bill was already saved a moment ago as %.', v_dup.number
      using errcode = '23505', hint = 'duplicate_invoice:' || v_dup.id::text;
  end if;

  insert into public.invoices (business_id, branch_id, patient_id, type, number, invoice_date, revenue_source, salesperson_id,
    appointment_id, inter_state, gross_paise, discount_paise, taxable_paise, cgst_paise, sgst_paise, igst_paise,
    round_off_paise, total_paise, notes, created_by)
  values (v_business, v_branch, v_patient, v_type, app.next_document_number(v_branch, v_type, v_date), v_date,
    trim(p_header->>'revenue_source'), (p_header->>'salesperson_id')::uuid, v_appointment,
    coalesce((p_header->>'inter_state')::boolean, false),
    (p_header->>'gross_paise')::bigint, (p_header->>'discount_paise')::bigint, (p_header->>'taxable_paise')::bigint,
    (p_header->>'cgst_paise')::bigint, (p_header->>'sgst_paise')::bigint, (p_header->>'igst_paise')::bigint,
    coalesce((p_header->>'round_off_paise')::integer, 0), (p_header->>'total_paise')::bigint,
    nullif(trim(p_header->>'notes'), ''), v_staff)
  returning id into v_id;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_sort := v_sort + 1;
    insert into public.invoice_items (invoice_id, sort, kind, ref_id, description, sac_code, qty, rate_paise, discount_label,
      gst_pct, gst_mode, taxable, gross_paise, discount_paise, taxable_paise, cgst_paise, sgst_paise, igst_paise, total_paise, performed_by)
    values (v_id, v_sort, v_item->>'kind', (v_item->>'ref_id')::uuid, trim(v_item->>'description'), nullif(v_item->>'sac_code', ''),
      (v_item->>'qty')::numeric, (v_item->>'rate_paise')::bigint, nullif(v_item->>'discount_label', ''),
      (v_item->>'gst_pct')::numeric, v_item->>'gst_mode', (v_item->>'taxable')::boolean,
      (v_item->>'gross_paise')::bigint, (v_item->>'discount_paise')::bigint, (v_item->>'taxable_paise')::bigint,
      (v_item->>'cgst_paise')::bigint, (v_item->>'sgst_paise')::bigint, (v_item->>'igst_paise')::bigint,
      (v_item->>'total_paise')::bigint, (v_item->>'performed_by')::uuid);
  end loop;

  select sum(gross_paise) g, sum(discount_paise) d, sum(taxable_paise) t, sum(cgst_paise) c, sum(sgst_paise) sg, sum(igst_paise) i
    into s from public.invoice_items where invoice_id = v_id;
  if exists (select 1 from public.invoices where id = v_id and (gross_paise, discount_paise, taxable_paise, cgst_paise, sgst_paise, igst_paise)
             is distinct from (s.g, s.d, s.t, s.c, s.sg, s.i)) then
    raise exception 'Invoice totals don''t match its lines' using errcode = '23514';
  end if;
  if exists (select 1 from public.invoices where id = v_id and ((inter_state and cgst_paise > 0) or (not inter_state and igst_paise > 0))) then
    raise exception 'Tax type doesn''t match the place of supply' using errcode = '23514';
  end if;
  return v_id;
end;
$function$;

-- ───────── 4. A cancelled visit's procedure task is cancelled too ─────────

create or replace function app.appointment_tasks_follow()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  t public.care_tasks;
  v_reason text;
begin
  if new.status is not distinct from old.status then return null; end if;
  if new.status in ('cancelled', 'no_show') then
    v_reason := case new.status when 'cancelled' then 'Visit cancelled' else 'Patient didn''t come (no-show)' end
      || coalesce(': ' || nullif(trim(new.cancellation_reason), ''), '');
    for t in
      update public.care_tasks set status = 'cancelled', cancel_reason = left(v_reason, 300)
       where appointment_id = new.id and kind = 'procedure' and status in ('open', 'in_progress')
      returning *
    loop
      perform app.notify_staff(app.task_recipients(t), 'task_cancelled', 'Cancelled: ' || t.title, v_reason, '/tasks/' || t.id);
    end loop;
  elsif old.status = 'no_show' and new.status in ('scheduled', 'confirmed') then
    -- The no-show was a mistake: give the task back.
    update public.care_tasks set status = 'open', cancel_reason = null, started_at = null, started_by = null
     where appointment_id = new.id and kind = 'procedure' and status = 'cancelled'
       and cancel_reason like 'Patient didn''t come (no-show)%';
  end if;
  return null;
end;
$$;

drop trigger if exists appointment_tasks_follow on public.appointments;
create trigger appointment_tasks_follow after update of status on public.appointments
  for each row execute function app.appointment_tasks_follow();
