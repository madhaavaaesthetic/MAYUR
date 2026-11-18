-- 039 · SMS-OTP consent: the Message Central verification sent to the patient for one consent form.
-- The code itself never reaches MAYUR's database; the server action validates it with Message Central
-- and only then records the acceptance (method 'otp', evidence = masked phone + this request id).

create table public.consent_otp_requests (
  id                   uuid primary key default app.uuid7(),
  business_id          uuid not null references public.businesses (id),
  patient_id           uuid not null references public.patients (id),
  consent_document_id  uuid not null references public.consent_documents (id),
  verification_id      text not null,
  phone_masked         text not null,
  requested_by         uuid not null references public.staff_profiles (id),
  created_at           timestamptz not null default now()
);
create index consent_otp_requests_patient_idx on public.consent_otp_requests (patient_id, created_at desc);
create index consent_otp_requests_document_idx on public.consent_otp_requests (consent_document_id);
create index consent_otp_requests_business_idx on public.consent_otp_requests (business_id);
create index consent_otp_requests_by_idx on public.consent_otp_requests (requested_by);

revoke all on public.consent_otp_requests from anon;
grant select, insert on public.consent_otp_requests to authenticated;
alter table public.consent_otp_requests enable row level security;
create policy consent_otp_requests_select on public.consent_otp_requests for select to authenticated
  using (business_id = (select app.staff_business_id()) and requested_by = (select app.staff_id()));
create policy consent_otp_requests_insert on public.consent_otp_requests for insert to authenticated
  with check (business_id = (select app.staff_business_id()) and requested_by = (select app.staff_id())
              and ((select app.has_perm('patients', 'edit')) or (select app.has_perm('photos', 'create'))));

-- A patient may read the consent texts they accepted. Looked up through a definer helper so the
-- documents policy doesn't re-enter consent_acceptances' policies (infinite recursion).
create or replace function app.my_consent_document_ids()
returns setof uuid language sql stable security definer set search_path = '' as $$
  select a.consent_document_id from public.consent_acceptances a where a.patient_id = app.patient_id()
$$;
revoke all on function app.my_consent_document_ids() from public, anon;
grant execute on function app.my_consent_document_ids() to authenticated;
alter policy consent_documents_select on public.consent_documents
  using (business_id = (select app.staff_business_id())
         or (status <> 'draft' and id in (select app.my_consent_document_ids())));

-- Clean-up for a refused photo (e.g. the consent gate): the uploader may delete their own object
-- only while no photos row points at it. Stored clinical photos stay undeletable.
create policy clinical_photos_delete_orphan on storage.objects for delete to authenticated
  using (bucket_id = 'clinical-photos' and owner = (select auth.uid())
         and (storage.foldername(name))[1] = (select app.staff_business_id())::text
         and not exists (select 1 from public.photos p where p.file_path = storage.objects.name));
