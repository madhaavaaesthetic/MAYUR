-- 038 · Consent manager (plan §4 "009", PRD §6.16) + photo export log.
-- Versioned consent documents (draft → published → archived; publishing archives the previous
-- version of the same kind/language/service). Acceptances are append-only and record the exact
-- version, method (on-screen signature, SMS OTP, or staff-witnessed), when and by whom.
-- Photo gate: once a photo-consent document is published, a photo can only be stored for a patient
-- who has accepted the CURRENT published version.

create table public.consent_documents (
  id            uuid primary key default app.uuid7(),
  business_id   uuid not null references public.businesses (id),
  kind          text not null check (kind in ('photo', 'treatment', 'procedure', 'general')),
  title         text not null check (length(trim(title)) > 0),
  lang          text not null default 'en' check (lang in ('en', 'hi', 'or', 'mr')),
  service_id    uuid references public.services (id),
  body          text not null check (length(trim(body)) > 0),
  version       integer not null default 1,
  status        text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  published_at  timestamptz,
  created_by    uuid references public.staff_profiles (id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index consent_documents_business_idx on public.consent_documents (business_id, kind, status);
create index consent_documents_service_idx on public.consent_documents (service_id);
create index consent_documents_created_by_idx on public.consent_documents (created_by);
create unique index consent_documents_one_published on public.consent_documents (business_id, kind, lang, coalesce(service_id, '00000000-0000-0000-0000-000000000000'::uuid)) where status = 'published';
create trigger consent_documents_updated_at before update on public.consent_documents for each row execute function app.set_updated_at();
create trigger audit after insert or update or delete on public.consent_documents for each row execute function app.audit_row();

create table public.consent_acceptances (
  id                   uuid primary key default app.uuid7(),
  business_id          uuid not null references public.businesses (id),
  branch_id            uuid not null references public.branches (id),
  patient_id           uuid not null references public.patients (id),
  consent_document_id  uuid not null references public.consent_documents (id),
  method               text not null check (method in ('signature', 'otp', 'witnessed')),
  -- signature: vector strokes [[x,y,…],…] normalised 0–1; otp: { phone_masked, verified_at }
  evidence             jsonb not null default '{}'::jsonb,
  signer_name          text not null,
  signer_relation      text not null default 'self',   -- self / parent / guardian …
  appointment_id       uuid references public.appointments (id),
  captured_by          uuid references public.staff_profiles (id),
  accepted_at          timestamptz not null default now()
);
create index consent_acceptances_patient_idx on public.consent_acceptances (patient_id, accepted_at desc);
create index consent_acceptances_document_idx on public.consent_acceptances (consent_document_id);
create index consent_acceptances_branch_idx on public.consent_acceptances (branch_id);
create index consent_acceptances_business_idx on public.consent_acceptances (business_id);
create index consent_acceptances_appointment_idx on public.consent_acceptances (appointment_id);
create index consent_acceptances_captured_by_idx on public.consent_acceptances (captured_by);
create trigger audit after insert or update or delete on public.consent_acceptances for each row execute function app.audit_row();

create table public.photo_exports (
  id           uuid primary key default app.uuid7(),
  business_id  uuid not null references public.businesses (id),
  photo_id     uuid not null references public.photos (id),
  watermarked  boolean not null,
  anonymized   boolean not null,
  purpose      text not null check (purpose in ('patient', 'consultation', 'marketing', 'conference', 'other')),
  exported_by  uuid references public.staff_profiles (id),
  exported_at  timestamptz not null default now()
);
create index photo_exports_photo_idx on public.photo_exports (photo_id);
create index photo_exports_business_idx on public.photo_exports (business_id);
create index photo_exports_by_idx on public.photo_exports (exported_by);

-- ───────────── RLS ─────────────
revoke all on public.consent_documents, public.consent_acceptances, public.photo_exports from anon;
grant select, insert, update on public.consent_documents to authenticated;
grant select, insert on public.consent_acceptances, public.photo_exports to authenticated;
alter table public.consent_documents enable row level security;
alter table public.consent_acceptances enable row level security;
alter table public.photo_exports enable row level security;

create policy consent_documents_select on public.consent_documents for select to authenticated
  using (business_id = (select app.staff_business_id())
         or (status <> 'draft' and exists (select 1 from public.consent_acceptances c where c.consent_document_id = consent_documents.id and c.patient_id = (select app.patient_id()))));
create policy consent_documents_insert on public.consent_documents for insert to authenticated
  with check (business_id = (select app.staff_business_id()) and (select app.has_perm('settings', 'edit')));
-- Published text is frozen: only drafts can be edited; status moves go through publish_consent_document.
create policy consent_documents_update on public.consent_documents for update to authenticated
  using (business_id = (select app.staff_business_id()) and (select app.has_perm('settings', 'edit')) and status = 'draft')
  with check (business_id = (select app.staff_business_id()) and (select app.has_perm('settings', 'edit')) and status = 'draft');

create policy consent_acceptances_select on public.consent_acceptances for select to authenticated
  using (((select app.has_perm('patients', 'view')) and branch_id in (select app.accessible_branch_ids()))
         or patient_id = (select app.patient_id()));
create policy consent_acceptances_insert on public.consent_acceptances for insert to authenticated
  with check (((select app.has_perm('patients', 'edit')) or (select app.has_perm('photos', 'create')))
              and branch_id in (select app.accessible_branch_ids())
              and business_id = (select app.staff_business_id())
              and captured_by = (select app.staff_id())
              and exists (select 1 from public.consent_documents d where d.id = consent_document_id and d.status = 'published' and d.business_id = consent_acceptances.business_id)
              and exists (select 1 from public.patients p where p.id = patient_id and p.business_id = consent_acceptances.business_id));

create policy photo_exports_select on public.photo_exports for select to authenticated
  using (business_id = (select app.staff_business_id()) and (select app.has_perm('photos', 'view')));
create policy photo_exports_insert on public.photo_exports for insert to authenticated
  with check (business_id = (select app.staff_business_id()) and (select app.has_perm('photos', 'export')) and exported_by = (select app.staff_id()));

/** Publishes a draft: archives the current published version of the same kind/language/service. */
create or replace function public.publish_consent_document(p_document uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v public.consent_documents;
  v_prev integer;
begin
  select * into v from public.consent_documents where id = p_document for update;
  if v.id is null or v.business_id <> app.staff_business_id() then raise exception 'Document not found'; end if;
  if not app.has_perm('settings', 'edit') then raise exception 'You can''t publish consent forms' using errcode = '42501'; end if;
  if v.status <> 'draft' then raise exception 'Only drafts can be published' using errcode = '23514'; end if;
  select coalesce(max(version), 0) into v_prev from public.consent_documents
   where business_id = v.business_id and kind = v.kind and lang = v.lang and service_id is not distinct from v.service_id and status <> 'draft';
  update public.consent_documents set status = 'archived'
   where business_id = v.business_id and kind = v.kind and lang = v.lang and service_id is not distinct from v.service_id and status = 'published';
  update public.consent_documents set status = 'published', version = v_prev + 1, published_at = now() where id = p_document;
end;
$$;

create or replace function public.archive_consent_document(p_document uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not app.has_perm('settings', 'edit') then raise exception 'You can''t change consent forms' using errcode = '42501'; end if;
  update public.consent_documents set status = 'archived' where id = p_document and business_id = app.staff_business_id() and status = 'published';
end;
$$;
revoke all on function public.publish_consent_document(uuid), public.archive_consent_document(uuid) from public, anon;
grant execute on function public.publish_consent_document(uuid), public.archive_consent_document(uuid) to authenticated;

/** Photo gate: with a published photo-consent form, the patient must have accepted the current version. */
create or replace function app.photos_consent_gate()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.consent_documents d where d.business_id = new.business_id and d.kind = 'photo' and d.status = 'published')
     and not exists (
       select 1 from public.consent_acceptances a join public.consent_documents d on d.id = a.consent_document_id
       where a.patient_id = new.patient_id and d.kind = 'photo' and d.status = 'published') then
    raise exception 'The patient hasn''t signed the current photo consent. Capture it first.' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger photos_consent_gate before insert on public.photos for each row execute function app.photos_consent_gate();
