-- 042 · SOP compliance S1 (PRD §6.17): roles per SOP designation, mandatory fields, journey gates.

-- ───────────── Roles & permissions ─────────────
update public.roles set label = 'Center Head', description = 'Clinic manager: branch operations, approvals, closure, complaints, audits, reports.' where key = 'branch_manager';
update public.roles set label = 'Receptionist', description = 'Front office: enquiries, booking, registration, billing and collections, follow-ups, feedback.' where key = 'front_desk';
update public.roles set label = 'Pharmacist / Inventory in-charge', description = 'Stock receipt and verification, FEFO issue, expiry register, pharmacy sales.' where key = 'pharmacist';
update public.roles set description = 'Equipment readiness, authorised procedures, treatment records, sterilisation and waste registers.' where key = 'technician';
update public.roles set description = 'Billing, collections, receipts, daily reconciliation, inventory and purchase records.' where key = 'accountant';
insert into public.roles (key, label, description, sort)
values ('hr_admin', 'Admin / HR', 'Attendance, leave, shift changes, training, SOP acknowledgements, joining to exit.', 11)
on conflict (key) do nothing;

insert into public.role_permissions (role_key, module, action) values
  -- Authorised clinical professionals record treatments and take clinical consents.
  ('doctor', 'clinical', 'treat'), ('doctor', 'clinical', 'consent'),
  ('therapist', 'clinical', 'treat'), ('therapist', 'clinical', 'consent'),
  ('technician', 'clinical', 'treat'), ('technician', 'clinical', 'consent'), ('technician', 'appointments', 'edit'),
  -- Accounts team: billing, collections, reconciliation; inventory & purchase records (approval stays with the Center Head).
  ('accountant', 'billing', 'create'), ('accountant', 'billing', 'edit'),
  ('accountant', 'pharmacy', 'view'), ('accountant', 'pharmacy', 'create'), ('accountant', 'pharmacy', 'edit'),
  -- Admin / HR
  ('hr_admin', 'dashboard', 'view'), ('hr_admin', 'staff', 'view'), ('hr_admin', 'staff', 'create'), ('hr_admin', 'staff', 'edit'),
  ('hr_admin', 'hr', 'view'), ('hr_admin', 'hr', 'edit'), ('hr_admin', 'hr', 'approve'), ('hr_admin', 'reports', 'view'),
  -- Center Head: operations registers, audits, HR approvals.
  ('branch_manager', 'operations', 'view'), ('branch_manager', 'operations', 'create'), ('branch_manager', 'operations', 'edit'), ('branch_manager', 'operations', 'approve'),
  ('branch_manager', 'audits', 'view'), ('branch_manager', 'audits', 'create'), ('branch_manager', 'audits', 'edit'),
  ('branch_manager', 'hr', 'view'), ('branch_manager', 'hr', 'approve'),
  ('branch_manager', 'clinical', 'consent')
on conflict do nothing;

-- ───────────── Medical history declaration (Receptionist SOP 3.4) ─────────────
-- { conditions: text|null, allergies: text|null, medications: text|null, pregnancy: 'no'|'pregnant'|'breastfeeding'|null, notes }
-- A null list means "None" was ticked explicitly; the declaration is complete once declared_at is set.
alter table public.patients add column medical_history jsonb;
alter table public.patients add column medical_history_declared_at timestamptz;
alter table public.patients add column medical_history_declared_by uuid references public.staff_profiles (id);
alter table public.patients add column medical_history_reviewed_at timestamptz;
alter table public.patients add column medical_history_reviewed_by uuid references public.staff_profiles (id);
create index patients_mh_declared_by_idx on public.patients (medical_history_declared_by);
create index patients_mh_reviewed_by_idx on public.patients (medical_history_reviewed_by);

-- ───────────── Services & equipment needed for treatment records ─────────────
alter table public.services add column equipment_kind text;     -- e.g. 'laser': a treatment record must name a machine of this kind
alter table public.services add column aftercare text;          -- doctor-approved aftercare instructions (prefilled on the record)
alter table public.services add column preparation text;        -- what the patient must do before the visit (SOP 3.3), shown at booking
alter table public.services add column protocol text;           -- centrally approved procedure protocol (Medical Director); catalog.edit = Super Admin only
alter table public.equipment add column status text not null default 'in_service' check (status in ('in_service', 'out_of_service', 'retired'));

-- ───────────── Consultation SOP checklist (Doctor SOP 4.1) ─────────────
-- { identity_verified, history_reviewed, assessment_done, options_explained, risks_explained, contraindications_checked, next_step }
alter table public.consultations add column sop jsonb not null default '{}'::jsonb;

create or replace function app.consultation_sop_gate()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  k text;
begin
  if coalesce(trim(new.chief_complaint), '') = '' then raise exception 'Record the patient''s concern (chief complaint)' using errcode = '23514'; end if;
  foreach k in array array['identity_verified', 'history_reviewed', 'assessment_done', 'options_explained', 'risks_explained', 'contraindications_checked'] loop
    if coalesce((new.sop->>k)::boolean, false) is not true then
      raise exception 'Consultation SOP step missing: %', replace(k, '_', ' ') using errcode = '23514';
    end if;
  end loop;
  if cardinality(new.diagnosis) = 0 and coalesce(trim(new.data->>'assessment'), '') = '' then
    raise exception 'Record the assessment or diagnosis' using errcode = '23514';
  end if;
  if new.follow_up_date is null and coalesce(trim(new.sop->>'next_step'), '') = '' then
    raise exception 'Schedule the treatment or a follow-up (next step)' using errcode = '23514';
  end if;
  if not exists (select 1 from public.patients where id = new.patient_id and medical_history_declared_at is not null) then
    raise exception 'The patient''s medical history declaration is missing. Complete it on the patient record first.' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger consultations_sop_gate before insert or update on public.consultations for each row execute function app.consultation_sop_gate();

create or replace function app.consultation_history_reviewed()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.patients set medical_history_reviewed_at = now(), medical_history_reviewed_by = coalesce(new.doctor_id, app.staff_id()) where id = new.patient_id;
  return new;
end;
$$;
create trigger consultations_history_reviewed after insert or update on public.consultations for each row execute function app.consultation_history_reviewed();

-- ───────────── Consent helpers ─────────────
/** Null when the patient has every consent a treatment needs, else a message naming what's missing. */
create or replace function app.consent_gaps(p_patient uuid, p_services uuid[])
returns text language plpgsql stable security definer set search_path = '' as $$
declare
  v_business uuid := (select business_id from public.patients where id = p_patient);
  v_missing text[] := '{}';
  d record;
begin
  if exists (select 1 from public.consent_documents where business_id = v_business and kind = 'treatment' and status = 'published')
     and not exists (select 1 from public.consent_acceptances a join public.consent_documents c on c.id = a.consent_document_id
                     where a.patient_id = p_patient and c.kind = 'treatment' and c.status = 'published') then
    v_missing := v_missing || (select title from public.consent_documents where business_id = v_business and kind = 'treatment' and status = 'published' order by published_at desc limit 1);
  end if;
  for d in select distinct on (c.service_id) c.service_id, c.title from public.consent_documents c
            where c.business_id = v_business and c.kind = 'procedure' and c.status = 'published' and c.service_id = any(coalesce(p_services, '{}'))
            order by c.service_id, c.published_at desc loop
    if not exists (select 1 from public.consent_acceptances a join public.consent_documents c on c.id = a.consent_document_id
                   where a.patient_id = p_patient and c.kind = 'procedure' and c.status = 'published' and c.service_id = d.service_id) then
      v_missing := v_missing || d.title;
    end if;
  end loop;
  if cardinality(v_missing) = 0 then return null; end if;
  return 'Informed consent needed first: ' || array_to_string(v_missing, ', ') || '. A doctor, therapist or technician captures it on the patient''s Consents tab.';
end;
$$;

-- Clinical consents (photo, treatment, procedure) are taken by authorised clinical professionals; reception takes general declarations.
alter policy consent_acceptances_insert on public.consent_acceptances
  with check (branch_id in (select app.accessible_branch_ids())
              and business_id = (select app.staff_business_id())
              and captured_by = (select app.staff_id())
              and exists (select 1 from public.consent_documents d where d.id = consent_document_id and d.status = 'published' and d.business_id = consent_acceptances.business_id
                          and ((d.kind = 'general' and ((select app.has_perm('patients', 'edit')) or (select app.has_perm('clinical', 'consent'))))
                               or (d.kind <> 'general' and (select app.has_perm('clinical', 'consent')))))
              and exists (select 1 from public.patients p where p.id = patient_id and p.business_id = consent_acceptances.business_id));

-- ───────────── Treatment record (SOP 4.4) ─────────────
create table public.treatment_records (
  id                   uuid primary key default app.uuid7(),
  business_id          uuid not null references public.businesses (id),
  branch_id            uuid not null references public.branches (id),
  patient_id           uuid not null references public.patients (id),
  appointment_id       uuid references public.appointments (id),
  package_session_id   uuid references public.package_instance_sessions (id),
  care_task_id         uuid references public.care_tasks (id),
  service_id           uuid references public.services (id),
  procedure_name       text not null check (length(trim(procedure_name)) > 0),
  performed_by         uuid not null references public.staff_profiles (id),
  performer_name       text not null,
  performer_role       text not null,
  performed_at         timestamptz not null default now(),
  equipment_id         uuid references public.equipment (id),
  parameters           jsonb not null default '[]'::jsonb check (jsonb_typeof(parameters) = 'array'),
  products             jsonb not null default '[]'::jsonb check (jsonb_typeof(products) = 'array'),
  no_products          boolean not null default false,
  body_part_ids        uuid[] not null default '{}',
  -- Preparation & infection control (SOP 4.2/4.3 "Preparation", 5.2): every key true.
  safety               jsonb not null,
  instrument_pack      text,             -- sterilised pack / cycle no. used, when instruments are used (SOP 5.3)
  observations         text not null check (length(trim(observations)) >= 3),
  aftercare            text not null check (length(trim(aftercare)) >= 3),
  follow_up_date       date,
  no_follow_up_reason  text,
  created_at           timestamptz not null default now(),
  check (follow_up_date is not null or length(trim(coalesce(no_follow_up_reason, ''))) > 0),
  check (no_products or jsonb_array_length(products) > 0)
);
create index treatment_records_patient_idx on public.treatment_records (patient_id, performed_at desc);
create index treatment_records_branch_idx on public.treatment_records (branch_id, performed_at desc);
create index treatment_records_business_idx on public.treatment_records (business_id);
create index treatment_records_appointment_idx on public.treatment_records (appointment_id);
create index treatment_records_session_idx on public.treatment_records (package_session_id);
create index treatment_records_task_idx on public.treatment_records (care_task_id);
create index treatment_records_service_idx on public.treatment_records (service_id);
create index treatment_records_by_idx on public.treatment_records (performed_by);
create index treatment_records_equipment_idx on public.treatment_records (equipment_id, performed_at desc);
create trigger audit after insert or update or delete on public.treatment_records for each row execute function app.audit_row();

revoke all on public.treatment_records from anon;
revoke insert, update, delete, truncate on public.treatment_records from authenticated;
grant select on public.treatment_records to authenticated;
alter table public.treatment_records enable row level security;
create policy treatment_records_select on public.treatment_records for select to authenticated
  using (branch_id in (select app.accessible_branch_ids()) and ((select app.has_perm('clinical', 'view')) or (select app.has_perm('clinical', 'treat'))));

/**
 * Records a treatment per SOP 4.4 and does everything that follows from it in one transaction:
 * consent check, equipment check, consumables out of stock (FEFO), package session completion,
 * care-task closure, and a follow-up task for the front office.
 * p: { branch_id, patient_id, appointment_id?, package_session_id?, care_task_id?, service_id?, procedure_name,
 *      equipment_id?, parameters: [{label,value}], products: [{product_id, qty, batch_id?}], no_products,
 *      body_part_ids: [], observations, aftercare, follow_up_date?, no_follow_up_reason?, signed_off? }
 */
create or replace function public.record_treatment(p jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_branch uuid := (p->>'branch_id')::uuid;
  v_patient uuid := (p->>'patient_id')::uuid;
  v_service uuid := (p->>'service_id')::uuid;
  v_appt uuid := (p->>'appointment_id')::uuid;
  v_session uuid := (p->>'package_session_id')::uuid;
  v_task uuid := (p->>'care_task_id')::uuid;
  v_staff public.staff_profiles;
  v_business uuid;
  v_svc public.services;
  v_eq public.equipment;
  v_gap text;
  v_services uuid[];
  v_id uuid;
  v_item jsonb;
  v_parts uuid[];
  k text;
begin
  foreach k in array array['room_prepared', 'equipment_ready', 'consumables_ready', 'hand_hygiene', 'ppe', 'area_disinfected', 'waste_disposed'] loop
    if coalesce((p->'safety'->>k)::boolean, false) is not true then
      raise exception 'Confirm the SOP preparation / infection-control step: %', replace(k, '_', ' ') using errcode = '23514';
    end if;
  end loop;
  if not app.has_perm('clinical', 'treat') then raise exception 'Only doctors, therapists and technicians record treatments' using errcode = '42501'; end if;
  if v_branch not in (select app.accessible_branch_ids()) then raise exception 'You don''t work at that branch' using errcode = '42501'; end if;
  select * into v_staff from public.staff_profiles where id = app.staff_id();
  select business_id into v_business from public.branches where id = v_branch;
  if not exists (select 1 from public.patients where id = v_patient and business_id = v_business) then raise exception 'Patient not found'; end if;
  if v_appt is not null and not exists (select 1 from public.appointments where id = v_appt and patient_id = v_patient) then raise exception 'That appointment isn''t this patient''s'; end if;
  if v_session is not null then
    if not exists (select 1 from public.package_instance_sessions s join public.package_instances i on i.id = s.instance_id where s.id = v_session and i.patient_id = v_patient) then
      raise exception 'That package session isn''t this patient''s';
    end if;
    v_appt := coalesce(v_appt, (select appointment_id from public.package_instance_sessions where id = v_session));
  end if;
  if v_task is not null and not exists (select 1 from public.care_tasks where id = v_task and patient_id = v_patient) then raise exception 'That task isn''t this patient''s'; end if;

  -- Consent before treatment.
  v_services := case when v_service is not null then array[v_service] else '{}' end;
  if v_appt is not null then v_services := v_services || coalesce((select array_agg(service_id) from public.appointment_services where appointment_id = v_appt), '{}'); end if;
  if v_session is not null then v_services := v_services || coalesce((select array_agg(service_id) from public.package_instance_session_services where session_id = v_session), '{}'); end if;
  v_gap := app.consent_gaps(v_patient, v_services);
  if v_gap is not null then raise exception '%', v_gap using errcode = '23514'; end if;

  -- Equipment: required when the service needs a machine; must be in service at this branch.
  if v_service is not null then select * into v_svc from public.services where id = v_service and business_id = v_business; end if;
  if (p->>'equipment_id') is not null then
    select * into v_eq from public.equipment where id = (p->>'equipment_id')::uuid and branch_id = v_branch;
    if v_eq.id is null then raise exception 'That machine isn''t at this branch'; end if;
    if v_eq.status <> 'in_service' then raise exception '% is out of service. Use another machine or ask the Center Head.', v_eq.name using errcode = '23514'; end if;
    if v_svc.equipment_kind is not null and coalesce(v_eq.kind, '') <> v_svc.equipment_kind then raise exception '% needs a % machine', v_svc.name, v_svc.equipment_kind using errcode = '23514'; end if;
  elsif v_svc.equipment_kind is not null then
    raise exception 'Record which % machine was used for %', v_svc.equipment_kind, v_svc.name using errcode = '23514';
  end if;

  select coalesce(array_agg(id), '{}') into v_parts from public.body_parts
   where business_id = v_business and id in (select (jsonb_array_elements_text(coalesce(p->'body_part_ids', '[]'::jsonb)))::uuid);

  insert into public.treatment_records (business_id, branch_id, patient_id, appointment_id, package_session_id, care_task_id, service_id,
    procedure_name, performed_by, performer_name, performer_role, equipment_id, parameters, products, no_products, body_part_ids,
    safety, instrument_pack, observations, aftercare, follow_up_date, no_follow_up_reason)
  values (v_business, v_branch, v_patient, v_appt, v_session, v_task, v_service,
    trim(coalesce(p->>'procedure_name', v_svc.name)), v_staff.id, v_staff.full_name, (select label from public.roles where key = v_staff.role_key),
    (p->>'equipment_id')::uuid, coalesce(p->'parameters', '[]'::jsonb), coalesce(p->'products', '[]'::jsonb), coalesce((p->>'no_products')::boolean, false), v_parts,
    p->'safety', nullif(trim(p->>'instrument_pack'), ''), trim(coalesce(p->>'observations', '')), trim(coalesce(p->>'aftercare', '')), (p->>'follow_up_date')::date, nullif(trim(p->>'no_follow_up_reason'), ''))
  returning id into v_id;

  -- Consumables used come out of this branch's stock, earliest expiry first.
  for v_item in select * from jsonb_array_elements(coalesce(p->'products', '[]'::jsonb)) loop
    if not exists (select 1 from public.products where id = (v_item->>'product_id')::uuid and business_id = v_business) then raise exception 'Unknown product'; end if;
    perform app.stock_take_fefo(v_branch, (v_item->>'product_id')::uuid, (v_item->>'qty')::numeric, (v_item->>'batch_id')::uuid,
      'consumption', 'treatment_records', v_id, v_staff.id);
  end loop;

  if v_session is not null then
    perform public.record_session_completion(v_session, v_parts, p->>'observations', coalesce((p->>'signed_off')::boolean, false));
  end if;
  if v_task is not null then
    perform public.complete_care_task(v_task, jsonb_build_object('treatment_record_id', v_id, 'notes', p->>'observations',
      'parameters', coalesce(p->'parameters', '[]'::jsonb), 'outcome', 'Treatment recorded'));
  end if;

  -- Follow-up is the front office's job (SOP 3.2): leave them a task.
  if (p->>'follow_up_date') is not null then
    insert into public.care_tasks (business_id, branch_id, patient_id, kind, title, instructions, priority, due_at, appointment_id, assigned_role, created_by, details)
    values (v_business, v_branch, v_patient, 'follow_up', 'Book follow-up: ' || trim(coalesce(p->>'procedure_name', v_svc.name)),
      'Follow-up due ' || to_char((p->>'follow_up_date')::date, 'DD Mon YYYY') || ' (recorded by ' || v_staff.full_name || ').',
      'normal', ((p->>'follow_up_date')::date - 2)::timestamptz, v_appt, 'front_desk', v_staff.id, jsonb_build_object('treatment_record_id', v_id));
    perform app.notify_staff(app.staff_in_role(v_branch, 'front_desk'), 'task_assigned', 'Book follow-up',
      (select full_name from public.patients where id = v_patient) || ' · due ' || to_char((p->>'follow_up_date')::date, 'DD Mon'), '/tasks');
  end if;
  return v_id;
end;
$$;
revoke all on function public.record_treatment(jsonb), app.consent_gaps(uuid, uuid[]), app.consultation_sop_gate(), app.consultation_history_reviewed() from public, anon;
grant execute on function public.record_treatment(jsonb) to authenticated;

-- Procedure tasks close only through a treatment record.
create or replace function app.care_task_procedure_gate()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'done' and old.status <> 'done' and new.kind = 'procedure'
     and not exists (select 1 from public.treatment_records where care_task_id = new.id) then
    raise exception 'Record the treatment (SOP treatment record) to finish a procedure task' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger care_tasks_procedure_gate before update of status on public.care_tasks for each row execute function app.care_task_procedure_gate();

-- Package sessions complete only with a treatment record (session marked done through its appointment counts when that appointment has one).
create or replace function app.session_treatment_gate()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'completed' and old.status <> 'completed'
     and not exists (select 1 from public.treatment_records where package_session_id = new.id
                     or (new.appointment_id is not null and appointment_id = new.appointment_id)) then
    raise exception 'Record the treatment details (SOP treatment record) to complete this session' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger package_sessions_treatment_gate before update of status on public.package_instance_sessions for each row execute function app.session_treatment_gate();

-- ───────────── Appointment journey gates ─────────────
create or replace function app.appointments_sop_gate()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_gap text;
begin
  if new.status = old.status or new.patient_id is null then return new; end if;
  -- Registration complete before the visit starts.
  if new.status in ('checked_in', 'engaged', 'completed') and old.status not in ('checked_in', 'engaged', 'completed')
     and not exists (select 1 from public.patients where id = new.patient_id and medical_history_declared_at is not null) then
    raise exception 'Complete the patient''s registration first: medical history, allergies and current medications (Receptionist SOP 3.4).' using errcode = '23514';
  end if;
  -- Informed consent before a procedure starts.
  if new.type = 'procedure' and new.status in ('engaged', 'completed') and old.status not in ('engaged', 'completed') then
    v_gap := app.consent_gaps(new.patient_id, coalesce((select array_agg(service_id) from public.appointment_services where appointment_id = new.id), '{}'));
    if v_gap is not null then raise exception '%', v_gap using errcode = '23514'; end if;
  end if;
  -- Documentation before the visit is closed.
  if new.status = 'completed' then
    if new.type = 'procedure' and not exists (select 1 from public.treatment_records where appointment_id = new.id) then
      raise exception 'Record the treatment (SOP 4.4: procedure, parameters, products, observations, aftercare, follow-up) before completing.' using errcode = '23514';
    end if;
    if new.type = 'consultation' and not exists (select 1 from public.consultations where appointment_id = new.id) then
      raise exception 'Document the consultation before completing the visit (Doctor SOP 4.1).' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;
create trigger appointments_sop_gate before update of status on public.appointments for each row execute function app.appointments_sop_gate();

-- ───────────── Payments: verify digital transactions (Accountant SOP 7.2) ─────────────
create or replace function app.payment_split_ref_gate()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.method in ('upi', 'card', 'bank') and length(trim(coalesce(new.txn_ref, ''))) < 4 then
    raise exception 'Enter the % transaction reference to confirm the payment went through', upper(new.method) using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger payment_splits_ref_gate before insert on public.payment_splits for each row execute function app.payment_split_ref_gate();

revoke all on function app.care_task_procedure_gate(), app.session_treatment_gate(), app.appointments_sop_gate(), app.payment_split_ref_gate() from public, anon, authenticated;
