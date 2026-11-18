-- 034 · Portal prescription header: letterhead, doctor and the consultation's diagnosis/advice for a
-- prescription the signed-in patient may see (own + patient_visible). Hand-picked fields only.
create or replace function public.portal_rx_header(p_prescription uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'branch', jsonb_build_object('name', b.name, 'address', b.address, 'phone', b.phone, 'email', b.email),
    'doctor', case when s.id is null then null else jsonb_build_object('full_name', s.full_name, 'specialization', s.specialization, 'registration_no', s.registration_no) end,
    'diagnosis', coalesce(to_jsonb(c.diagnosis), '[]'::jsonb),
    'advice', c.advice,
    'follow_up_date', c.follow_up_date)
  from public.prescriptions r
  join public.branches b on b.id = r.branch_id
  left join public.staff_profiles s on s.id = r.doctor_id
  left join public.consultations c on c.id = r.consultation_id
  where r.id = p_prescription and r.patient_visible and r.patient_id = app.patient_id()
$$;
revoke all on function public.portal_rx_header(uuid) from public, anon;
grant execute on function public.portal_rx_header(uuid) to authenticated;
