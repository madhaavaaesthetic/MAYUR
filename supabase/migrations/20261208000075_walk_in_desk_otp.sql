-- 8 Dec 2026: walk-in registration at the desk.
--
-- Reception verifies a walk-in patient's mobile with an SMS code (2Factor) before registering them, so the
-- number the patient later signs in to the portal with is known to be theirs.
--
-- 1. desk_otp_requests: one row per code sent from the desk. Server-only (secret key), like
--    portal_otp_requests: staff never read verification ids.
-- 2. patients.phone_verified_at / phone_verified_by: when and by whom the mobile was last verified.

create table if not exists public.desk_otp_requests (
  id               uuid primary key default app.uuid7(),
  business_id      uuid not null references public.businesses (id),
  branch_id        uuid not null references public.branches (id),
  phone            text not null check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  verification_id  text not null,
  status           text not null default 'sent' check (status in ('sent', 'verified', 'failed', 'used')),
  attempts         integer not null default 0,
  requested_by     uuid not null references public.staff_profiles (id),
  created_at       timestamptz not null default now(),
  verified_at      timestamptz
);
create index if not exists desk_otp_requests_phone_idx on public.desk_otp_requests (phone, created_at);
create index if not exists desk_otp_requests_staff_idx on public.desk_otp_requests (requested_by, created_at);
create index if not exists desk_otp_requests_branch_idx on public.desk_otp_requests (branch_id);
create index if not exists desk_otp_requests_business_idx on public.desk_otp_requests (business_id);

alter table public.desk_otp_requests enable row level security;
revoke all on public.desk_otp_requests from anon, authenticated;

alter table public.patients add column if not exists phone_verified_at timestamptz;
alter table public.patients add column if not exists phone_verified_by uuid references public.staff_profiles (id);
create index if not exists patients_phone_verified_by_idx on public.patients (phone_verified_by);

-- A change of mobile number un-verifies it.
create or replace function app.patients_phone_unverify()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.phone is distinct from old.phone and new.phone_verified_at is not distinct from old.phone_verified_at then
    new.phone_verified_at := null;
    new.phone_verified_by := null;
  end if;
  return new;
end $$;
drop trigger if exists patients_phone_unverify on public.patients;
create trigger patients_phone_unverify before update of phone on public.patients
  for each row execute function app.patients_phone_unverify();
