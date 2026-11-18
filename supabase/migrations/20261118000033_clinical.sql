-- 033 · Clinical (plan §4 "008", PRD §6.7): consultation templates (form schema as data),
-- consultations (one per appointment), prescription templates and prescriptions.
-- Permissions: clinical.view to read (doctor, manager, therapist, counsellor, pharmacist),
-- clinical.create/edit to write (doctors; super admin passes everything). Front desk and accountant
-- have no clinical access. Patients see their own prescriptions in the portal (patient_visible);
-- consultation notes stay staff-only.

create table public.consultation_templates (
  id           uuid primary key default app.uuid7(),
  business_id  uuid not null references public.businesses (id),
  specialty    text not null check (specialty in ('dermatology', 'hair', 'aesthetic', 'general')),
  name         text not null,
  -- [{ key, label, type: text|textarea|number|select|multiselect|checkbox, options?: [..], hint? }]
  schema       jsonb not null check (jsonb_typeof(schema) = 'array'),
  sort         smallint not null default 0,
  is_active    boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (business_id, name)
);

create table public.consultations (
  id               uuid primary key default app.uuid7(),
  business_id      uuid not null references public.businesses (id),
  branch_id        uuid not null references public.branches (id),
  patient_id       uuid not null references public.patients (id),
  appointment_id   uuid unique references public.appointments (id),
  doctor_id        uuid references public.staff_profiles (id),
  template_id      uuid references public.consultation_templates (id),
  chief_complaint  text,
  data             jsonb not null default '{}'::jsonb,
  diagnosis        text[] not null default '{}',
  advice           text,
  follow_up_date   date,
  created_by       uuid references public.staff_profiles (id),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index consultations_patient_idx on public.consultations (patient_id, created_at);
create index consultations_branch_idx on public.consultations (branch_id);
create index consultations_business_idx on public.consultations (business_id);
create index consultations_doctor_idx on public.consultations (doctor_id);
create index consultations_template_idx on public.consultations (template_id);
create index consultations_created_by_idx on public.consultations (created_by);

create table public.rx_templates (
  id           uuid primary key default app.uuid7(),
  business_id  uuid not null references public.businesses (id),
  doctor_id    uuid references public.staff_profiles (id),   -- null = shared with all doctors
  name         text not null check (length(trim(name)) > 0),
  items        jsonb not null check (jsonb_typeof(items) = 'array'),
  notes        text,
  is_active    boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index rx_templates_business_idx on public.rx_templates (business_id);
create index rx_templates_doctor_idx on public.rx_templates (doctor_id);

create table public.prescriptions (
  id               uuid primary key default app.uuid7(),
  business_id      uuid not null references public.businesses (id),
  branch_id        uuid not null references public.branches (id),
  patient_id       uuid not null references public.patients (id),
  consultation_id  uuid references public.consultations (id),
  appointment_id   uuid references public.appointments (id),
  doctor_id        uuid references public.staff_profiles (id),
  -- [{ drug, strength?, dose?, frequency?, duration?, route?, instructions? }]
  items            jsonb not null check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) between 1 and 40),
  notes            text,
  patient_visible  boolean not null default true,
  created_by       uuid references public.staff_profiles (id),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index prescriptions_patient_idx on public.prescriptions (patient_id, created_at);
create index prescriptions_branch_idx on public.prescriptions (branch_id);
create index prescriptions_business_idx on public.prescriptions (business_id);
create index prescriptions_consultation_idx on public.prescriptions (consultation_id);
create index prescriptions_appointment_idx on public.prescriptions (appointment_id);
create index prescriptions_doctor_idx on public.prescriptions (doctor_id);
create index prescriptions_created_by_idx on public.prescriptions (created_by);

create trigger consultation_templates_updated_at before update on public.consultation_templates for each row execute function app.set_updated_at();
create trigger consultations_updated_at before update on public.consultations for each row execute function app.set_updated_at();
create trigger rx_templates_updated_at before update on public.rx_templates for each row execute function app.set_updated_at();
create trigger prescriptions_updated_at before update on public.prescriptions for each row execute function app.set_updated_at();
create trigger audit after insert or update or delete on public.consultations for each row execute function app.audit_row();
create trigger audit after insert or update or delete on public.prescriptions for each row execute function app.audit_row();
create trigger audit after insert or update or delete on public.consultation_templates for each row execute function app.audit_row();

-- ───────────── Grants & RLS ─────────────
revoke all on public.consultation_templates, public.consultations, public.rx_templates, public.prescriptions from anon;
grant select, insert, update on public.consultation_templates, public.consultations, public.rx_templates, public.prescriptions to authenticated;

alter table public.consultation_templates enable row level security;
alter table public.consultations enable row level security;
alter table public.rx_templates enable row level security;
alter table public.prescriptions enable row level security;

create policy consultation_templates_select on public.consultation_templates for select to authenticated
  using (business_id = (select app.staff_business_id()) and (select app.has_perm('clinical', 'view')));
create policy consultation_templates_insert on public.consultation_templates for insert to authenticated
  with check (business_id = (select app.staff_business_id()) and (select app.has_perm('clinical', 'edit')));
create policy consultation_templates_update on public.consultation_templates for update to authenticated
  using (business_id = (select app.staff_business_id()) and (select app.has_perm('clinical', 'edit')))
  with check (business_id = (select app.staff_business_id()) and (select app.has_perm('clinical', 'edit')));

create policy consultations_select on public.consultations for select to authenticated
  using ((select app.has_perm('clinical', 'view')) and branch_id in (select app.accessible_branch_ids()));
create policy consultations_insert on public.consultations for insert to authenticated
  with check ((select app.has_perm('clinical', 'create')) and branch_id in (select app.accessible_branch_ids())
              and business_id = (select app.staff_business_id())
              and exists (select 1 from public.patients p where p.id = patient_id and p.business_id = consultations.business_id));
create policy consultations_update on public.consultations for update to authenticated
  using ((select app.has_perm('clinical', 'edit')) and branch_id in (select app.accessible_branch_ids()))
  with check ((select app.has_perm('clinical', 'edit')) and branch_id in (select app.accessible_branch_ids()));

-- Rx templates: everyone clinical sees shared + own; doctors manage their own; super admin manages all.
create policy rx_templates_select on public.rx_templates for select to authenticated
  using (business_id = (select app.staff_business_id()) and (select app.has_perm('clinical', 'view')));
create policy rx_templates_insert on public.rx_templates for insert to authenticated
  with check (business_id = (select app.staff_business_id()) and (select app.has_perm('clinical', 'create'))
              and (doctor_id = (select app.staff_id()) or (select app.is_super_admin())));
create policy rx_templates_update on public.rx_templates for update to authenticated
  using (business_id = (select app.staff_business_id()) and (doctor_id = (select app.staff_id()) or (select app.is_super_admin())))
  with check (business_id = (select app.staff_business_id()) and (doctor_id = (select app.staff_id()) or (select app.is_super_admin())));

create policy prescriptions_select on public.prescriptions for select to authenticated
  using (((select app.has_perm('clinical', 'view')) and branch_id in (select app.accessible_branch_ids()))
         or (patient_id = (select app.patient_id()) and patient_visible));
create policy prescriptions_insert on public.prescriptions for insert to authenticated
  with check ((select app.has_perm('clinical', 'create')) and branch_id in (select app.accessible_branch_ids())
              and business_id = (select app.staff_business_id())
              and exists (select 1 from public.patients p where p.id = patient_id and p.business_id = prescriptions.business_id));
create policy prescriptions_update on public.prescriptions for update to authenticated
  using ((select app.has_perm('clinical', 'edit')) and branch_id in (select app.accessible_branch_ids()))
  with check ((select app.has_perm('clinical', 'edit')) and branch_id in (select app.accessible_branch_ids()));

-- ───────────── Starter consultation forms (structure only; the clinic edits/extends) ─────────────
insert into public.consultation_templates (business_id, specialty, name, sort, schema)
select b.id, t.specialty, t.name, t.sort, t.schema::jsonb from public.businesses b cross join (values
  ('dermatology', 'Dermatology consultation', 1, '[
    {"key":"duration","label":"Duration of complaint","type":"text"},
    {"key":"site","label":"Site / distribution","type":"text"},
    {"key":"morphology","label":"Lesion morphology","type":"textarea"},
    {"key":"skin_type","label":"Fitzpatrick skin type","type":"select","options":["I","II","III","IV","V","VI"]},
    {"key":"history","label":"Past treatments / medicines","type":"textarea"},
    {"key":"allergies","label":"Allergies","type":"text"},
    {"key":"pregnant_lactating","label":"Pregnant or breastfeeding","type":"checkbox"},
    {"key":"examination","label":"Examination findings","type":"textarea"}]'),
  ('hair', 'Hair & scalp consultation', 2, '[
    {"key":"pattern","label":"Pattern","type":"select","options":["Androgenetic (male)","Female pattern","Diffuse shedding","Patchy (alopecia areata)","Scarring","Other"]},
    {"key":"norwood","label":"Norwood / Ludwig grade","type":"text"},
    {"key":"duration","label":"Duration of hair loss","type":"text"},
    {"key":"family_history","label":"Family history","type":"checkbox"},
    {"key":"pull_test","label":"Hair-pull test","type":"select","options":["Negative","Positive"]},
    {"key":"trichoscopy","label":"Trichoscopy findings","type":"textarea"},
    {"key":"donor","label":"Donor area assessment","type":"textarea"},
    {"key":"grafts_estimate","label":"Estimated grafts (if transplant)","type":"number"},
    {"key":"investigations","label":"Investigations advised","type":"multiselect","options":["CBC","Serum ferritin","Vitamin D","Vitamin B12","Thyroid profile","Hormone profile"]}]'),
  ('aesthetic', 'Aesthetic consultation', 3, '[
    {"key":"concerns","label":"Concerns","type":"multiselect","options":["Pigmentation","Acne / scars","Fine lines","Volume loss","Dull skin","Unwanted hair","Open pores"]},
    {"key":"skin_type","label":"Fitzpatrick skin type","type":"select","options":["I","II","III","IV","V","VI"]},
    {"key":"previous_procedures","label":"Previous procedures","type":"textarea"},
    {"key":"expectations","label":"Patient expectations","type":"textarea"},
    {"key":"contraindications","label":"Contraindications checked","type":"checkbox"},
    {"key":"plan","label":"Proposed plan","type":"textarea"}]')
) as t(specialty, name, sort, schema)
on conflict (business_id, name) do nothing;
