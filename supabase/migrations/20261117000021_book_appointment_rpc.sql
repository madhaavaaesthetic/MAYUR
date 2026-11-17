-- 021 · Atomic booking: appointment + its services in one transaction.
-- SECURITY INVOKER, so the caller's RLS policies and the appointment triggers apply unchanged.
-- Availability (capacity, breaks, leave) is checked by the app's slot engine before calling this.

create or replace function public.book_appointment(
  p_branch_id uuid,
  p_patient_id uuid,
  p_guest_name text,
  p_guest_phone text,
  p_type text,
  p_status text,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_staff_id uuid,
  p_room_id uuid,
  p_notes text,
  p_source text,
  p_services jsonb
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid;
  v_business uuid;
begin
  if p_status not in ('draft', 'tentative', 'scheduled', 'confirmed') then
    raise exception 'New appointments start as draft, tentative, scheduled or confirmed' using errcode = '22023';
  end if;
  select b.business_id into v_business from public.branches b where b.id = p_branch_id;

  insert into public.appointments (business_id, branch_id, patient_id, guest_name, guest_phone, type, status,
                                   starts_at, ends_at, staff_id, room_id, notes, source)
  values (v_business, p_branch_id, p_patient_id, p_guest_name, p_guest_phone, p_type, p_status,
          p_starts_at, p_ends_at, p_staff_id, p_room_id, p_notes, coalesce(p_source, 'staff'))
  returning id into v_id;

  insert into public.appointment_services (appointment_id, service_id, duration_minutes)
  select v_id, (s ->> 'service_id')::uuid, (s ->> 'duration_minutes')::int
  from jsonb_array_elements(coalesce(p_services, '[]'::jsonb)) s;

  return v_id;
end;
$$;

revoke all on function public.book_appointment(uuid, uuid, text, text, text, text, timestamptz, timestamptz, uuid, uuid, text, text, jsonb) from public, anon;
grant execute on function public.book_appointment(uuid, uuid, text, text, text, text, timestamptz, timestamptz, uuid, uuid, text, text, jsonb) to authenticated;
