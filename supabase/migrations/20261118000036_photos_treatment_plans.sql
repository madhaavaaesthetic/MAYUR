-- 036 · Clinical photos + treatment plans with face markup (plan §4 "008/009", PRD §6.7–6.8;
-- Cliniceo treatment-plan screen: annotated face, recommended procedures with parameters and
-- body areas, cost summary).
-- Photos live in the private Storage bucket "clinical-photos" under {business_id}/{patient_id}/…;
-- access follows photos.view / photos.create. Markup is vector data (normalised 0–1 coordinates)
-- stored with the plan, so the original photo is never altered.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('clinical-photos', 'clinical-photos', false, 10485760, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy clinical_photos_read on storage.objects for select to authenticated
  using (bucket_id = 'clinical-photos' and (storage.foldername(name))[1] = (select app.staff_business_id())::text
         and (select app.has_perm('photos', 'view')));
create policy clinical_photos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'clinical-photos' and (storage.foldername(name))[1] = (select app.staff_business_id())::text
              and (select app.has_perm('photos', 'create')));

create table public.photos (
  id                   uuid primary key default app.uuid7(),
  business_id          uuid not null references public.businesses (id),
  branch_id            uuid not null references public.branches (id),
  patient_id           uuid not null references public.patients (id),
  appointment_id       uuid references public.appointments (id),
  kind                 text not null default 'before' check (kind in ('before', 'after', 'during', 'progress', 'other')),
  angle                text not null default 'front' check (angle in ('front', 'left', 'right', 'top', 'back', 'close_up', 'other')),
  body_part_id         uuid references public.body_parts (id),
  file_path            text not null unique,
  width                integer,
  height               integer,
  caption              text,
  taken_at             timestamptz not null default now(),
  consent_confirmed    boolean not null default false,
  patient_visible      boolean not null default false,
  is_active            boolean not null default true,
  created_by           uuid references public.staff_profiles (id),
  created_at           timestamptz not null default now(),
  check (consent_confirmed)  -- no photo without the patient's photo consent (manager for versions comes next)
);
create index photos_patient_idx on public.photos (patient_id, taken_at desc);
create index photos_branch_idx on public.photos (branch_id);
create index photos_business_idx on public.photos (business_id);
create index photos_appointment_idx on public.photos (appointment_id);
create index photos_body_part_idx on public.photos (body_part_id);
create index photos_created_by_idx on public.photos (created_by);
create trigger audit after insert or update or delete on public.photos for each row execute function app.audit_row();

create table public.treatment_plans (
  id               uuid primary key default app.uuid7(),
  business_id      uuid not null references public.businesses (id),
  branch_id        uuid not null references public.branches (id),
  patient_id       uuid not null references public.patients (id),
  consultation_id  uuid references public.consultations (id),
  doctor_id        uuid references public.staff_profiles (id),
  title            text not null default 'Treatment plan',
  status           text not null default 'draft' check (status in ('draft', 'proposed', 'accepted', 'declined', 'completed')),
  photo_id         uuid references public.photos (id),
  base_diagram     text not null default 'face_front' check (base_diagram in ('face_front', 'face_left', 'face_right', 'scalp_top', 'body_front', 'body_back')),
  -- [{ id, tool: pen|arrow|circle|text|pin, points: [x,y,…] (0–1), color, label?, item_id? }]
  markup           jsonb not null default '[]'::jsonb check (jsonb_typeof(markup) = 'array'),
  notes            text,
  total_paise      bigint not null default 0 check (total_paise >= 0),
  created_by       uuid references public.staff_profiles (id),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index treatment_plans_patient_idx on public.treatment_plans (patient_id, created_at desc);
create index treatment_plans_branch_idx on public.treatment_plans (branch_id);
create index treatment_plans_business_idx on public.treatment_plans (business_id);
create index treatment_plans_consultation_idx on public.treatment_plans (consultation_id);
create index treatment_plans_doctor_idx on public.treatment_plans (doctor_id);
create index treatment_plans_photo_idx on public.treatment_plans (photo_id);
create index treatment_plans_created_by_idx on public.treatment_plans (created_by);
create trigger treatment_plans_updated_at before update on public.treatment_plans for each row execute function app.set_updated_at();
create trigger audit after insert or update or delete on public.treatment_plans for each row execute function app.audit_row();

create table public.treatment_plan_items (
  id             uuid primary key default app.uuid7(),
  plan_id        uuid not null references public.treatment_plans (id) on delete cascade,
  sort           smallint not null,
  kind           text not null default 'service' check (kind in ('service', 'package', 'product', 'other')),
  ref_id         uuid,
  description    text not null check (length(trim(description)) > 0),
  -- [{ label, value }] e.g. Type of peel: Glycolic acid, Concentration: 20%
  params         jsonb not null default '[]'::jsonb check (jsonb_typeof(params) = 'array'),
  body_part_ids  uuid[] not null default '{}',
  sessions       integer not null default 1 check (sessions between 1 and 100),
  price_paise    bigint not null default 0 check (price_paise >= 0),
  notes          text
);
create index treatment_plan_items_plan_idx on public.treatment_plan_items (plan_id, sort);

revoke all on public.photos, public.treatment_plans, public.treatment_plan_items from anon;
grant select, insert, update on public.photos, public.treatment_plans to authenticated;
grant select, insert, update, delete on public.treatment_plan_items to authenticated;
alter table public.photos enable row level security;
alter table public.treatment_plans enable row level security;
alter table public.treatment_plan_items enable row level security;

create policy photos_select on public.photos for select to authenticated
  using (((select app.has_perm('photos', 'view')) and branch_id in (select app.accessible_branch_ids()))
         or (patient_id = (select app.patient_id()) and patient_visible and is_active));
create policy photos_insert on public.photos for insert to authenticated
  with check ((select app.has_perm('photos', 'create')) and branch_id in (select app.accessible_branch_ids())
              and business_id = (select app.staff_business_id())
              and file_path like (select app.staff_business_id())::text || '/' || patient_id::text || '/%');
create policy photos_update on public.photos for update to authenticated
  using ((select app.has_perm('photos', 'edit')) and branch_id in (select app.accessible_branch_ids()))
  with check ((select app.has_perm('photos', 'edit')) and branch_id in (select app.accessible_branch_ids()));

-- Plans: clinical team reads; doctors (clinical.create) write. Counsellors can read to quote.
create policy treatment_plans_select on public.treatment_plans for select to authenticated
  using ((select app.has_perm('clinical', 'view')) and branch_id in (select app.accessible_branch_ids()));
create policy treatment_plans_insert on public.treatment_plans for insert to authenticated
  with check ((select app.has_perm('clinical', 'create')) and branch_id in (select app.accessible_branch_ids())
              and business_id = (select app.staff_business_id())
              and exists (select 1 from public.patients p where p.id = patient_id and p.business_id = treatment_plans.business_id));
create policy treatment_plans_update on public.treatment_plans for update to authenticated
  using ((select app.has_perm('clinical', 'edit')) and branch_id in (select app.accessible_branch_ids()))
  with check ((select app.has_perm('clinical', 'edit')) and branch_id in (select app.accessible_branch_ids()));

create policy treatment_plan_items_select on public.treatment_plan_items for select to authenticated
  using (exists (select 1 from public.treatment_plans t where t.id = treatment_plan_items.plan_id));
create policy treatment_plan_items_insert on public.treatment_plan_items for insert to authenticated
  with check ((select app.has_perm('clinical', 'create')) and exists (
    select 1 from public.treatment_plans t where t.id = treatment_plan_items.plan_id and t.branch_id in (select app.accessible_branch_ids())));
create policy treatment_plan_items_update on public.treatment_plan_items for update to authenticated
  using ((select app.has_perm('clinical', 'edit')) and exists (
    select 1 from public.treatment_plans t where t.id = treatment_plan_items.plan_id and t.branch_id in (select app.accessible_branch_ids())))
  with check ((select app.has_perm('clinical', 'edit')) and exists (
    select 1 from public.treatment_plans t where t.id = treatment_plan_items.plan_id and t.branch_id in (select app.accessible_branch_ids())));
create policy treatment_plan_items_delete on public.treatment_plan_items for delete to authenticated
  using ((select app.has_perm('clinical', 'edit')) and exists (
    select 1 from public.treatment_plans t where t.id = treatment_plan_items.plan_id and t.branch_id in (select app.accessible_branch_ids())
      and t.status in ('draft', 'proposed')));
