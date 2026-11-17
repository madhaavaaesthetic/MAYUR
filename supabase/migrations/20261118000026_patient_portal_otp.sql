-- 026 · Patient portal OTP login (Message Central) + "My Record" read model.
-- Patients are registered by reception; the registered mobile is the login identity. The OTP
-- itself is generated and checked by Message Central (VerifyNow); MAYUR only stores the
-- verificationId so it can rate-limit sends and cap guesses. First successful login links
-- patients.portal_user_id to a Supabase auth user (app_metadata.kind = 'patient').

create table public.portal_otp_requests (
  id               uuid primary key default app.uuid7(),
  phone            text not null check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  -- Null when the number isn't a registered patient: nothing is sent, but the attempt still counts
  -- toward rate limits and the caller gets the same response (no patient enumeration).
  patient_id       uuid references public.patients (id),
  channel          text not null check (channel in ('SMS', 'WHATSAPP')),
  verification_id  text,
  status           text not null default 'sent' check (status in ('sent', 'verified', 'failed', 'unregistered')),
  attempts         integer not null default 0,
  ip_hash          text,
  created_at       timestamptz not null default now(),
  verified_at      timestamptz
);
create index portal_otp_requests_phone_idx on public.portal_otp_requests (phone, created_at);
create index portal_otp_requests_ip_idx on public.portal_otp_requests (ip_hash, created_at);
create index portal_otp_requests_patient_idx on public.portal_otp_requests (patient_id);

-- Server-only (secret key). No policies: anon/authenticated can never read verification ids.
alter table public.portal_otp_requests enable row level security;
revoke all on public.portal_otp_requests from anon, authenticated;

/**
 * Everything the signed-in patient may see about themselves, in one call. SECURITY DEFINER so the
 * patient never needs read access to staff_profiles/services/branches; columns are hand-picked here
 * (no staff contact details, no internal notes, no drafts).
 */
create or replace function public.portal_my_record()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_patient uuid := app.patient_id();
begin
  if v_patient is null then
    return null;
  end if;

  return jsonb_build_object(
    'patient', (
      select jsonb_build_object(
        'code', p.code,
        'full_name', p.full_name,
        'phone', p.phone,
        'email', p.email,
        'gender', p.gender,
        'date_of_birth', p.date_of_birth,
        'registered_branch', b.name,
        'business', bz.name
      )
      from public.patients p
      join public.branches b on b.id = p.registered_branch_id
      join public.businesses bz on bz.id = p.business_id
      where p.id = v_patient
    ),
    'appointments', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', a.id,
          'ref', a.ref,
          'starts_at', a.starts_at,
          'ends_at', a.ends_at,
          'status', a.status,
          'type', a.type,
          'branch', b.name,
          'timezone', b.timezone,
          'doctor', s.full_name,
          'services', coalesce((
            select jsonb_agg(sv.name order by sv.name)
            from public.appointment_services aps
            join public.services sv on sv.id = aps.service_id
            where aps.appointment_id = a.id
          ), '[]'::jsonb)
        ) order by a.starts_at desc)
      from public.appointments a
      join public.branches b on b.id = a.branch_id
      left join public.staff_profiles s on s.id = a.staff_id
      where a.patient_id = v_patient and a.status not in ('draft', 'tentative')
    ), '[]'::jsonb)
  );
end;
$$;
revoke all on function public.portal_my_record() from public, anon;
grant execute on function public.portal_my_record() to authenticated;
