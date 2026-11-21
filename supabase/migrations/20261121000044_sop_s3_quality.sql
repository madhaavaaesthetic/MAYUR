-- 044 · SOP compliance S3 — quality (PRD §6.17 items 7–10; SOP 5.5, 8.1, 8.3, 14).
-- Incident reports, the complaint register (SOP 8-step workflow), patient feedback, and internal
-- audits with corrective actions on the SOP audit schedule.

insert into public.role_permissions (role_key, module, action) values
  ('pharmacist', 'audits', 'view'), ('pharmacist', 'audits', 'create'),   -- weekly inventory review
  ('accountant', 'audits', 'view'), ('accountant', 'audits', 'create'),   -- monthly financial review
  ('doctor', 'audits', 'view'), ('hr_admin', 'audits', 'view'), ('hr_admin', 'audits', 'create')
on conflict do nothing;

-- ───────────── Incidents (SOP 5.5 "all incidents must be documented and reviewed") ─────────────
create table public.incidents (
  id                 uuid primary key default app.uuid7(),
  business_id        uuid not null references public.businesses (id),
  branch_id          uuid not null references public.branches (id),
  kind               text not null check (kind in ('reaction', 'medical_emergency', 'equipment_malfunction', 'infection_breach', 'referral', 'data_breach', 'other')),
  severity           text not null check (severity in ('minor', 'moderate', 'severe')),
  occurred_at        timestamptz not null,
  patient_id         uuid references public.patients (id),
  appointment_id     uuid references public.appointments (id),
  equipment_id       uuid references public.equipment (id),
  description        text not null check (length(trim(description)) >= 10),
  immediate_action   text not null check (length(trim(immediate_action)) >= 3),
  doctor_informed    boolean not null default false,
  status             text not null default 'open' check (status in ('open', 'under_review', 'closed')),
  clinical_review    text,
  reviewed_by        uuid references public.staff_profiles (id),
  root_cause         text,
  preventive_action  text,
  closed_by          uuid references public.staff_profiles (id),
  closed_at          timestamptz,
  reported_by        uuid not null references public.staff_profiles (id),
  created_at         timestamptz not null default now(),
  check (status <> 'closed' or (root_cause is not null and preventive_action is not null))
);
create index incidents_branch_idx on public.incidents (branch_id, occurred_at desc);
create index incidents_business_idx on public.incidents (business_id);
create index incidents_patient_idx on public.incidents (patient_id);
create index incidents_appointment_idx on public.incidents (appointment_id);
create index incidents_equipment_idx on public.incidents (equipment_id);
create index incidents_reported_by_idx on public.incidents (reported_by);
create index incidents_reviewed_by_idx on public.incidents (reviewed_by);
create index incidents_closed_by_idx on public.incidents (closed_by);
create trigger audit after insert or update or delete on public.incidents for each row execute function app.audit_row();

create or replace function public.report_incident(p jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_branch uuid := (p->>'branch_id')::uuid;
  v_business uuid;
  v_id uuid;
  v_kind text := p->>'kind';
begin
  if app.staff_id() is null or v_branch not in (select app.accessible_branch_ids()) then raise exception 'You don''t work at that branch' using errcode = '42501'; end if;
  select business_id into v_business from public.branches where id = v_branch;
  if (p->>'patient_id') is not null and not exists (select 1 from public.patients where id = (p->>'patient_id')::uuid and business_id = v_business) then raise exception 'Patient not found'; end if;
  insert into public.incidents (business_id, branch_id, kind, severity, occurred_at, patient_id, appointment_id, equipment_id, description, immediate_action, doctor_informed, reported_by)
  values (v_business, v_branch, v_kind, coalesce(p->>'severity', 'minor'), coalesce((p->>'occurred_at')::timestamptz, now()), (p->>'patient_id')::uuid,
    (p->>'appointment_id')::uuid, (p->>'equipment_id')::uuid, trim(p->>'description'), trim(p->>'immediate_action'), coalesce((p->>'doctor_informed')::boolean, false), app.staff_id())
  returning id into v_id;
  if v_kind = 'equipment_malfunction' and (p->>'equipment_id') is not null then
    perform public.report_equipment_event((p->>'equipment_id')::uuid, 'malfunction', 'Incident: ' || left(trim(p->>'description'), 200), null, null, null);
  end if;
  -- Doctors review clinical incidents; the Center Head owns every incident; data breaches go to management at once.
  perform app.notify_staff(app.staff_in_role(v_branch, 'branch_manager') || case when v_kind in ('reaction', 'medical_emergency', 'infection_breach', 'referral') then app.staff_in_role(v_branch, 'doctor') else '{}'::uuid[] end,
    'incident', 'Incident: ' || replace(v_kind, '_', ' ') || ' (' || coalesce(p->>'severity', 'minor') || ')', left(trim(p->>'description'), 140), '/quality?tab=incidents');
  if v_kind = 'data_breach' or p->>'severity' = 'severe' then
    perform app.notify_staff((select coalesce(array_agg(id), '{}') from public.staff_profiles where business_id = v_business and role_key = 'super_admin' and is_active),
      'incident', 'Urgent incident: ' || replace(v_kind, '_', ' '), left(trim(p->>'description'), 140), '/quality?tab=incidents');
  end if;
  return v_id;
end;
$$;

/** p_step: 'review' (clinical review — doctor or Center Head) or 'close' (Center Head: root cause + preventive action). */
create or replace function public.update_incident(p_incident uuid, p_step text, p_text text, p_text2 text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  r public.incidents;
begin
  select * into r from public.incidents where id = p_incident for update;
  if r.id is null or r.branch_id not in (select app.accessible_branch_ids()) then raise exception 'Incident not found'; end if;
  if r.status = 'closed' then raise exception 'This incident is closed' using errcode = '23514'; end if;
  if p_step = 'review' then
    if not (app.has_perm('clinical', 'create') or app.has_perm('operations', 'approve')) then raise exception 'A doctor or the Center Head reviews incidents' using errcode = '42501'; end if;
    if coalesce(trim(p_text), '') = '' then raise exception 'Write the review' using errcode = '23514'; end if;
    update public.incidents set clinical_review = trim(p_text), reviewed_by = app.staff_id(), status = 'under_review' where id = r.id;
  elsif p_step = 'close' then
    if not app.has_perm('operations', 'approve') then raise exception 'Only the Center Head closes incidents' using errcode = '42501'; end if;
    if r.kind in ('reaction', 'medical_emergency', 'infection_breach', 'referral') and r.clinical_review is null then raise exception 'A doctor must review this clinical incident first' using errcode = '23514'; end if;
    if coalesce(trim(p_text), '') = '' or coalesce(trim(p_text2), '') = '' then raise exception 'Record the root cause and the preventive action' using errcode = '23514'; end if;
    update public.incidents set root_cause = trim(p_text), preventive_action = trim(p_text2), status = 'closed', closed_by = app.staff_id(), closed_at = now() where id = r.id;
  else
    raise exception 'Unknown step';
  end if;
end;
$$;

-- ───────────── Complaint register (SOP 8.3) ─────────────
-- Complaint Received → Register → Inform Clinic Manager → Clinical Review (if applicable) → Investigation
-- → Appropriate Resolution → Patient Communication → Closure
create table public.complaints (
  id                     uuid primary key default app.uuid7(),
  business_id            uuid not null references public.businesses (id),
  branch_id              uuid not null references public.branches (id),
  patient_id             uuid references public.patients (id),
  complainant_name       text not null check (length(trim(complainant_name)) > 0),
  complainant_phone      text,
  channel                text not null check (channel in ('in_person', 'phone', 'email', 'online', 'other')),
  category               text not null check (category in ('service', 'clinical', 'billing', 'staff', 'facility', 'other')),
  is_clinical            boolean not null,
  description            text not null check (length(trim(description)) >= 10),
  status                 text not null default 'manager_informed'
                         check (status in ('manager_informed', 'clinical_review', 'investigating', 'resolved', 'communicated', 'closed')),
  reviewing_doctor_id    uuid references public.staff_profiles (id),
  clinical_review        text,
  investigation          text,
  resolution             text,
  patient_communication  text,
  registered_by          uuid not null references public.staff_profiles (id),
  closed_by              uuid references public.staff_profiles (id),
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  closed_at              timestamptz
);
create index complaints_branch_idx on public.complaints (branch_id, status, created_at desc);
create index complaints_business_idx on public.complaints (business_id);
create index complaints_patient_idx on public.complaints (patient_id);
create index complaints_doctor_idx on public.complaints (reviewing_doctor_id);
create index complaints_registered_by_idx on public.complaints (registered_by);
create index complaints_closed_by_idx on public.complaints (closed_by);
create trigger complaints_updated_at before update on public.complaints for each row execute function app.set_updated_at();
create trigger audit after insert or update or delete on public.complaints for each row execute function app.audit_row();

/** Registers a complaint and informs the Center Head (steps 1–3). Clinical complaints go to a doctor. */
create or replace function public.register_complaint(p jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_branch uuid := (p->>'branch_id')::uuid;
  v_business uuid;
  v_id uuid;
  v_clinical boolean := coalesce((p->>'is_clinical')::boolean, false) or p->>'category' = 'clinical';
begin
  if app.staff_id() is null or v_branch not in (select app.accessible_branch_ids()) then raise exception 'You don''t work at that branch' using errcode = '42501'; end if;
  select business_id into v_business from public.branches where id = v_branch;
  insert into public.complaints (business_id, branch_id, patient_id, complainant_name, complainant_phone, channel, category, is_clinical, description, reviewing_doctor_id, registered_by)
  values (v_business, v_branch, (p->>'patient_id')::uuid, trim(p->>'complainant_name'), nullif(trim(p->>'complainant_phone'), ''), p->>'channel', p->>'category', v_clinical,
    trim(p->>'description'), (p->>'reviewing_doctor_id')::uuid, app.staff_id())
  returning id into v_id;
  perform app.notify_staff(app.staff_in_role(v_branch, 'branch_manager'), 'complaint', 'Complaint registered: ' || (p->>'category'), left(trim(p->>'description'), 140), '/quality?tab=complaints');
  if v_clinical then
    perform app.notify_staff(case when (p->>'reviewing_doctor_id') is not null then array[(p->>'reviewing_doctor_id')::uuid] else app.staff_in_role(v_branch, 'doctor') end,
      'complaint', 'Clinical complaint for review', left(trim(p->>'description'), 140), '/quality?tab=complaints');
  end if;
  return v_id;
end;
$$;

/** Moves a complaint through steps 4–8 in order; each step records its text. */
create or replace function public.advance_complaint(p_complaint uuid, p_step text, p_text text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  c public.complaints;
  v_text text := nullif(trim(p_text), '');
begin
  select * into c from public.complaints where id = p_complaint for update;
  if c.id is null or c.branch_id not in (select app.accessible_branch_ids()) then raise exception 'Complaint not found'; end if;
  if c.status = 'closed' then raise exception 'This complaint is closed' using errcode = '23514'; end if;
  if v_text is null and p_step <> 'close' then raise exception 'Write what was done at this step' using errcode = '23514'; end if;
  if p_step = 'clinical_review' then
    if not c.is_clinical then raise exception 'Clinical review is only for clinical complaints' using errcode = '23514'; end if;
    if not app.has_perm('clinical', 'create') then raise exception 'Clinical complaints are reviewed by a doctor' using errcode = '42501'; end if;
    update public.complaints set clinical_review = v_text, reviewing_doctor_id = app.staff_id(), status = 'clinical_review' where id = c.id;
  elsif p_step = 'investigation' then
    if not app.has_perm('operations', 'approve') then raise exception 'The Center Head investigates complaints' using errcode = '42501'; end if;
    if c.is_clinical and c.clinical_review is null then raise exception 'A doctor must review this clinical complaint first' using errcode = '23514'; end if;
    update public.complaints set investigation = v_text, status = 'investigating' where id = c.id;
  elsif p_step = 'resolution' then
    if not app.has_perm('operations', 'approve') then raise exception 'The Center Head decides the resolution' using errcode = '42501'; end if;
    if c.investigation is null then raise exception 'Record the investigation first' using errcode = '23514'; end if;
    update public.complaints set resolution = v_text, status = 'resolved' where id = c.id;
  elsif p_step = 'communication' then
    if c.resolution is null then raise exception 'Decide the resolution first' using errcode = '23514'; end if;
    if not (app.has_perm('operations', 'approve') or app.has_perm('patients', 'edit')) then raise exception 'You can''t record patient communication' using errcode = '42501'; end if;
    update public.complaints set patient_communication = v_text, status = 'communicated' where id = c.id;
  elsif p_step = 'close' then
    if not app.has_perm('operations', 'approve') then raise exception 'Only the Center Head closes complaints' using errcode = '42501'; end if;
    if c.patient_communication is null then raise exception 'Record how the outcome was communicated to the patient first' using errcode = '23514'; end if;
    update public.complaints set status = 'closed', closed_by = app.staff_id(), closed_at = now() where id = c.id;
  else
    raise exception 'Unknown step';
  end if;
end;
$$;

-- ───────────── Patient feedback (SOP 6.1 "collect and record patient feedback") ─────────────
create table public.patient_feedback (
  id               uuid primary key default app.uuid7(),
  business_id      uuid not null references public.businesses (id),
  branch_id        uuid not null references public.branches (id),
  patient_id       uuid not null references public.patients (id),
  appointment_id   uuid references public.appointments (id),
  rating           smallint not null check (rating between 1 and 5),
  staff_rating     smallint check (staff_rating between 1 and 5),
  hygiene_rating   smallint check (hygiene_rating between 1 and 5),
  wait_rating      smallint check (wait_rating between 1 and 5),
  would_recommend  boolean,
  comments         text,
  source           text not null default 'staff' check (source in ('staff', 'portal')),
  collected_by     uuid references public.staff_profiles (id),
  created_at       timestamptz not null default now(),
  unique (appointment_id)
);
create index patient_feedback_branch_idx on public.patient_feedback (branch_id, created_at desc);
create index patient_feedback_business_idx on public.patient_feedback (business_id);
create index patient_feedback_patient_idx on public.patient_feedback (patient_id);
create index patient_feedback_collected_by_idx on public.patient_feedback (collected_by);

create or replace function app.feedback_low_score_alert()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.rating <= 2 then
    perform app.notify_staff(app.staff_in_role(new.branch_id, 'branch_manager'), 'feedback', 'Low feedback score: ' || new.rating || '/5',
      coalesce(left(new.comments, 140), (select full_name from public.patients where id = new.patient_id)), '/quality?tab=feedback');
  end if;
  return new;
end;
$$;
create trigger patient_feedback_low_score after insert on public.patient_feedback for each row execute function app.feedback_low_score_alert();

-- ───────────── Internal audits & corrective actions (SOP 14) ─────────────
create table public.audit_templates (
  id           uuid primary key default app.uuid7(),
  business_id  uuid not null references public.businesses (id),
  kind         text not null check (kind in ('daily_operational', 'hygiene', 'inventory', 'financial', 'branch', 'sop_review')),
  title        text not null,
  frequency    text not null check (frequency in ('daily', 'weekly', 'monthly', 'quarterly', 'annually')),
  responsible  text not null,
  questions    jsonb not null check (jsonb_typeof(questions) = 'array'),   -- [{area, question}]
  is_active    boolean not null default true
);
create index audit_templates_business_idx on public.audit_templates (business_id);

create table public.audits (
  id            uuid primary key default app.uuid7(),
  business_id   uuid not null references public.businesses (id),
  branch_id     uuid not null references public.branches (id),
  template_id   uuid not null references public.audit_templates (id),
  kind          text not null,
  audit_date    date not null,
  status        text not null default 'in_progress' check (status in ('in_progress', 'completed')),
  -- [{area, question, result: 'pass'|'fail'|'na', note}]
  results       jsonb not null default '[]'::jsonb,
  score_pct     numeric(5, 1),
  auditor_id    uuid not null references public.staff_profiles (id),
  completed_at  timestamptz,
  created_at    timestamptz not null default now()
);
create index audits_branch_idx on public.audits (branch_id, audit_date desc);
create index audits_business_idx on public.audits (business_id);
create index audits_template_idx on public.audits (template_id);
create index audits_auditor_idx on public.audits (auditor_id);

-- Branch Audit → Identify Non-Compliance → Record Observation → Assign Responsibility → Prepare Corrective Action
-- → Set Target Date → Verify Completion → Close Audit Observation
create table public.audit_observations (
  id                  uuid primary key default app.uuid7(),
  business_id         uuid not null references public.businesses (id),
  branch_id           uuid not null references public.branches (id),
  audit_id            uuid references public.audits (id),
  area                text not null,
  observation         text not null check (length(trim(observation)) >= 5),
  responsible_id      uuid references public.staff_profiles (id),
  corrective_action   text,
  target_date         date,
  status              text not null default 'open' check (status in ('open', 'assigned', 'done', 'verified', 'closed')),
  completion_note     text,
  completed_at        timestamptz,
  verified_by         uuid references public.staff_profiles (id),
  verified_at         timestamptz,
  closed_at           timestamptz,
  recorded_by         uuid not null references public.staff_profiles (id),
  created_at          timestamptz not null default now(),
  check (status in ('open') or (responsible_id is not null and corrective_action is not null and target_date is not null))
);
create index audit_observations_branch_idx on public.audit_observations (branch_id, status);
create index audit_observations_business_idx on public.audit_observations (business_id);
create index audit_observations_audit_idx on public.audit_observations (audit_id);
create index audit_observations_responsible_idx on public.audit_observations (responsible_id);
create index audit_observations_verified_by_idx on public.audit_observations (verified_by);
create index audit_observations_recorded_by_idx on public.audit_observations (recorded_by);

insert into public.audit_templates (business_id, kind, title, frequency, responsible, questions)
select b.id, x.kind, x.title, x.frequency, x.responsible, x.questions::jsonb from public.businesses b,
  (values
    ('daily_operational', 'Daily operational review', 'daily', 'Clinic Manager', '[
      {"area":"Administration","question":"Opening checklist completed and signed off"},
      {"area":"Front Office","question":"Reception attended throughout; patients greeted and guided"},
      {"area":"Front Office","question":"Today''s appointments registered with complete patient details and medical history"},
      {"area":"Clinical","question":"Consultations and treatments of the day documented in full"},
      {"area":"Finance","question":"Every service of the day billed; payments receipted"},
      {"area":"Patient Service","question":"Delays communicated; complaints registered the same day"},
      {"area":"Equipment","question":"Daily equipment checks done before first use"}]'),
    ('hygiene', 'Daily hygiene review', 'daily', 'Clinic Manager / Clinical Lead', '[
      {"area":"Hygiene","question":"Reception counters and seating clean"},
      {"area":"Hygiene","question":"Consultation room surfaces and equipment clean"},
      {"area":"Hygiene","question":"Treatment rooms disinfected between patients"},
      {"area":"Hygiene","question":"Instruments cleaned and sterilised; sterilisation register up to date"},
      {"area":"Hygiene","question":"Staff hand hygiene and PPE followed"},
      {"area":"Hygiene","question":"Washrooms cleaned and sanitised"},
      {"area":"Hygiene","question":"Waste segregated in colour-coded bins; biomedical waste register up to date"}]'),
    ('inventory', 'Weekly inventory review', 'weekly', 'Inventory In-charge', '[
      {"area":"Inventory","question":"Physical stock matches the system for sampled items (stock take)"},
      {"area":"Inventory","question":"Batch numbers and expiry dates verified; FEFO followed"},
      {"area":"Inventory","question":"Expired stock segregated and written off"},
      {"area":"Inventory","question":"Stock below minimum levels reordered with approval"},
      {"area":"Inventory","question":"Products stored as per manufacturer instructions"},
      {"area":"Inventory","question":"Consumption recorded against treatments"}]'),
    ('financial', 'Monthly financial review', 'monthly', 'Accounts / Operations', '[
      {"area":"Finance","question":"Daily closures done every day; cash reconciled and handed over"},
      {"area":"Finance","question":"UPI / card / bank payments match settlement statements"},
      {"area":"Finance","question":"Discounts within approved policy; overrides approved"},
      {"area":"Finance","question":"Refunds and credit notes authorised"},
      {"area":"Finance","question":"Package sales and utilisation records consistent"},
      {"area":"Finance","question":"Outstanding payments followed up"}]'),
    ('branch', 'Quarterly branch audit', 'quarterly', 'Central Operations', '[
      {"area":"Clinical","question":"Consultation and treatment documentation complete (sample 10 records)"},
      {"area":"Hygiene","question":"Cleaning and sterilisation records complete"},
      {"area":"Equipment","question":"Maintenance and usage records up to date; no overdue service or calibration"},
      {"area":"Inventory","question":"Stock, batch and expiry verification done weekly"},
      {"area":"Front Office","question":"Appointment and registration records complete"},
      {"area":"Finance","question":"Billing and reconciliation complete"},
      {"area":"HR","question":"Attendance recorded; training records current"},
      {"area":"Patient Service","question":"Feedback collected; complaints handled through to closure"},
      {"area":"Administration","question":"Opening and closing checklists signed off daily"}]'),
    ('sop_review', 'Annual SOP review', 'annually', 'Management', '[
      {"area":"Administration","question":"SOP manual reviewed for changes in services, equipment and regulations"},
      {"area":"Administration","question":"Revisions approved by Management and circulated to every branch"},
      {"area":"HR","question":"All staff trained on and acknowledged the current SOP version"}]')
  ) as x(kind, title, frequency, responsible, questions);

create or replace function public.start_audit(p_branch uuid, p_template uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  t public.audit_templates;
  v_id uuid;
begin
  if not app.has_perm('audits', 'create') or p_branch not in (select app.accessible_branch_ids()) then raise exception 'You can''t run audits at this branch' using errcode = '42501'; end if;
  select * into t from public.audit_templates where id = p_template and business_id = (select business_id from public.branches where id = p_branch) and is_active;
  if t.id is null then raise exception 'Unknown audit'; end if;
  insert into public.audits (business_id, branch_id, template_id, kind, audit_date, results, auditor_id)
  values (t.business_id, p_branch, t.id, t.kind, app.branch_date(p_branch, now()),
    (select jsonb_agg(q || jsonb_build_object('result', null, 'note', null)) from jsonb_array_elements(t.questions) q), app.staff_id())
  returning id into v_id;
  return v_id;
end;
$$;

/** Completes an audit: every question answered; each failure needs a note and becomes an observation (non-compliance). */
create or replace function public.complete_audit(p_audit uuid, p_results jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  a public.audits;
  r jsonb;
  v_pass int := 0;
  v_scored int := 0;
begin
  select * into a from public.audits where id = p_audit for update;
  if a.id is null or a.branch_id not in (select app.accessible_branch_ids()) then raise exception 'Audit not found'; end if;
  if a.status = 'completed' then raise exception 'This audit is already completed' using errcode = '23514'; end if;
  if a.auditor_id <> app.staff_id() and not app.has_perm('audits', 'edit') then raise exception 'Only the auditor can complete this audit' using errcode = '42501'; end if;
  if jsonb_array_length(p_results) <> jsonb_array_length(a.results) then raise exception 'Answer every question' using errcode = '23514'; end if;
  for r in select * from jsonb_array_elements(p_results) loop
    if coalesce(r->>'result', '') not in ('pass', 'fail', 'na') then raise exception 'Answer every question' using errcode = '23514'; end if;
    if r->>'result' = 'fail' and coalesce(trim(r->>'note'), '') = '' then raise exception 'Describe the non-compliance for: %', r->>'question' using errcode = '23514'; end if;
    if r->>'result' <> 'na' then v_scored := v_scored + 1; end if;
    if r->>'result' = 'pass' then v_pass := v_pass + 1; end if;
    if r->>'result' = 'fail' then
      insert into public.audit_observations (business_id, branch_id, audit_id, area, observation, recorded_by)
      values (a.business_id, a.branch_id, a.id, coalesce(r->>'area', 'General'), trim(r->>'question') || ': ' || trim(r->>'note'), app.staff_id());
    end if;
  end loop;
  update public.audits set results = p_results, status = 'completed', completed_at = now(),
    score_pct = case when v_scored = 0 then null else round(100.0 * v_pass / v_scored, 1) end where id = a.id;
  if exists (select 1 from public.audit_observations where audit_id = a.id) then
    perform app.notify_staff(app.staff_in_role(a.branch_id, 'branch_manager'), 'audit', 'Audit observations to assign',
      (select title from public.audit_templates where id = a.template_id), '/quality?tab=audits');
  end if;
end;
$$;

/** Corrective-action workflow. p_step: assign (Center Head: owner + action + target) · done (owner) · verify (Center Head, not the owner) · close. */
create or replace function public.update_observation(p_observation uuid, p_step text, p_responsible uuid, p_action text, p_target date, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  o public.audit_observations;
begin
  select * into o from public.audit_observations where id = p_observation for update;
  if o.id is null or o.branch_id not in (select app.accessible_branch_ids()) then raise exception 'Observation not found'; end if;
  if p_step = 'assign' then
    if not (app.has_perm('audits', 'edit') or app.has_perm('operations', 'approve')) then raise exception 'The Center Head assigns corrective actions' using errcode = '42501'; end if;
    if p_responsible is null or coalesce(trim(p_action), '') = '' or p_target is null then raise exception 'Choose who is responsible, the corrective action and a target date' using errcode = '23514'; end if;
    if o.status not in ('open', 'assigned') then raise exception 'Already %', o.status using errcode = '23514'; end if;
    update public.audit_observations set responsible_id = p_responsible, corrective_action = trim(p_action), target_date = p_target, status = 'assigned' where id = o.id;
    perform app.notify_staff(array[p_responsible], 'audit', 'Corrective action assigned to you', left(trim(p_action), 140) || ' · by ' || to_char(p_target, 'DD Mon'), '/quality?tab=audits');
  elsif p_step = 'done' then
    if o.status <> 'assigned' then raise exception 'Not assigned yet' using errcode = '23514'; end if;
    if o.responsible_id <> app.staff_id() and not app.has_perm('audits', 'edit') then raise exception 'Only the responsible person marks it done' using errcode = '42501'; end if;
    if coalesce(trim(p_note), '') = '' then raise exception 'Describe what was done' using errcode = '23514'; end if;
    update public.audit_observations set status = 'done', completion_note = trim(p_note), completed_at = now() where id = o.id;
  elsif p_step = 'verify' then
    if not (app.has_perm('audits', 'edit') or app.has_perm('operations', 'approve')) then raise exception 'The Center Head verifies completion' using errcode = '42501'; end if;
    if o.status <> 'done' then raise exception 'Mark it done first' using errcode = '23514'; end if;
    if o.responsible_id = app.staff_id() and not app.is_super_admin() then raise exception 'Someone other than the responsible person verifies it' using errcode = '42501'; end if;
    update public.audit_observations set status = 'verified', verified_by = app.staff_id(), verified_at = now() where id = o.id;
  elsif p_step = 'close' then
    if not (app.has_perm('audits', 'edit') or app.has_perm('operations', 'approve')) then raise exception 'The Center Head closes observations' using errcode = '42501'; end if;
    if o.status <> 'verified' then raise exception 'Verify completion first' using errcode = '23514'; end if;
    update public.audit_observations set status = 'closed', closed_at = now() where id = o.id;
  else
    raise exception 'Unknown step';
  end if;
end;
$$;

/** Audit schedule: when each audit kind was last completed at each branch. */
create view public.audit_schedule with (security_invoker = true) as
select t.id as template_id, t.kind, t.title, t.frequency, t.responsible, b.id as branch_id,
       (select max(a.audit_date) from public.audits a where a.template_id = t.id and a.branch_id = b.id and a.status = 'completed') as last_done,
       (select max(a.audit_date) from public.audits a where a.template_id = t.id and a.branch_id = b.id and a.status = 'completed')
         + case t.frequency when 'daily' then 1 when 'weekly' then 7 when 'monthly' then 30 when 'quarterly' then 91 else 365 end as next_due
  from public.audit_templates t join public.branches b on b.business_id = t.business_id
 where t.is_active and b.is_active;

-- ───────────── RLS & grants ─────────────
revoke all on public.incidents, public.complaints, public.patient_feedback, public.audit_templates, public.audits, public.audit_observations, public.audit_schedule from anon;
revoke insert, update, delete, truncate on public.incidents, public.complaints, public.audits, public.audit_observations from authenticated;
revoke update, delete, truncate on public.patient_feedback from authenticated;
revoke delete, truncate on public.audit_templates from authenticated;
grant select on public.incidents, public.complaints, public.patient_feedback, public.audit_templates, public.audits, public.audit_observations, public.audit_schedule to authenticated;
grant insert on public.patient_feedback to authenticated;
grant insert, update on public.audit_templates to authenticated;

alter table public.incidents enable row level security;
alter table public.complaints enable row level security;
alter table public.patient_feedback enable row level security;
alter table public.audit_templates enable row level security;
alter table public.audits enable row level security;
alter table public.audit_observations enable row level security;

create policy incidents_select on public.incidents for select to authenticated
  using (branch_id in (select app.accessible_branch_ids()) and (reported_by = (select app.staff_id()) or (select app.has_perm('operations', 'approve')) or (select app.has_perm('clinical', 'create'))));
create policy complaints_select on public.complaints for select to authenticated
  using (branch_id in (select app.accessible_branch_ids()) and (registered_by = (select app.staff_id()) or (select app.has_perm('operations', 'approve'))
         or (is_clinical and (select app.has_perm('clinical', 'create'))) or (select app.has_perm('patients', 'edit'))));
create policy patient_feedback_select on public.patient_feedback for select to authenticated
  using (branch_id in (select app.accessible_branch_ids()) and (select app.has_perm('patients', 'view')));
create policy patient_feedback_insert on public.patient_feedback for insert to authenticated
  with check (branch_id in (select app.accessible_branch_ids()) and business_id = (select app.staff_business_id()) and collected_by = (select app.staff_id())
              and source = 'staff' and (select app.has_perm('patients', 'edit'))
              and exists (select 1 from public.patients p where p.id = patient_id and p.business_id = patient_feedback.business_id));
create policy audit_templates_select on public.audit_templates for select to authenticated using (business_id = (select app.staff_business_id()));
create policy audit_templates_insert on public.audit_templates for insert to authenticated with check (business_id = (select app.staff_business_id()) and (select app.is_super_admin()));
create policy audit_templates_update on public.audit_templates for update to authenticated using (business_id = (select app.staff_business_id()) and (select app.is_super_admin())) with check (business_id = (select app.staff_business_id()));
create policy audits_select on public.audits for select to authenticated using (branch_id in (select app.accessible_branch_ids()) and (select app.has_perm('audits', 'view')));
create policy audit_observations_select on public.audit_observations for select to authenticated
  using (branch_id in (select app.accessible_branch_ids()) and ((select app.has_perm('audits', 'view')) or responsible_id = (select app.staff_id())));

revoke all on function public.report_incident(jsonb), public.update_incident(uuid, text, text, text), public.register_complaint(jsonb),
  public.advance_complaint(uuid, text, text), public.start_audit(uuid, uuid), public.complete_audit(uuid, jsonb),
  public.update_observation(uuid, text, uuid, text, date, text) from public, anon;
grant execute on function public.report_incident(jsonb), public.update_incident(uuid, text, text, text), public.register_complaint(jsonb),
  public.advance_complaint(uuid, text, text), public.start_audit(uuid, uuid), public.complete_audit(uuid, jsonb),
  public.update_observation(uuid, text, uuid, text, date, text) to authenticated;
revoke all on function app.feedback_low_score_alert() from public, anon, authenticated;
