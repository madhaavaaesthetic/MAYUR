-- 24 Dec 2026: the patient's treatment chart also lists visits already booked (next sessions, reviews),
-- so a long course shows what's coming as well as what's done. Same patient-facing rule as 079: date,
-- services, clinic and who it's with; no notes or internal details.

create or replace function public.portal_treatment_journey()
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
    'treatments', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', t.id,
        'at', coalesce(t.performed_at, t.created_at),
        'procedure', t.procedure_name,
        'service_id', t.service_id,
        'service', s.name,
        'clinic', b.name,
        'by', t.performer_name,
        'by_role', t.performer_role,
        'areas', coalesce((select jsonb_agg(bp.name order by bp.sort) from public.body_parts bp where bp.id = any(t.body_part_ids)), '[]'::jsonb),
        'products', coalesce((
          select jsonb_agg(jsonb_build_object('name', pr.name, 'qty', (it->>'qty')::numeric, 'unit', pr.unit))
            from jsonb_array_elements(coalesce(t.products, '[]'::jsonb)) it
            join public.products pr on pr.id = (it->>'product_id')::uuid), '[]'::jsonb),
        'aftercare', t.aftercare,
        'follow_up', t.follow_up_date,
        'package_instance_id', ps.instance_id,
        'package_name', pi.name,
        'session_seq', ps.seq,
        'package_total', pi.total_sessions
      ) order by coalesce(t.performed_at, t.created_at))
        from public.treatment_records t
        join public.branches b on b.id = t.branch_id
        left join public.services s on s.id = t.service_id
        left join public.package_instance_sessions ps on ps.id = t.package_session_id
        left join public.package_instances pi on pi.id = ps.instance_id
       where t.patient_id = v_patient), '[]'::jsonb),
    'consultations', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id,
        'at', c.created_at,
        'doctor', d.full_name,
        'clinic', b.name,
        'diagnosis', to_jsonb(coalesce(c.diagnosis, '{}'::text[])),
        'advice', c.advice,
        'follow_up', c.follow_up_date
      ) order by c.created_at)
        from public.consultations c
        join public.branches b on b.id = c.branch_id
        left join public.staff_profiles d on d.id = c.doctor_id
       where c.patient_id = v_patient), '[]'::jsonb),
    'upcoming', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', a.id,
        'at', a.starts_at,
        'type', a.type,
        'status', a.status,
        'services', coalesce((select jsonb_agg(sv.name order by sv.name) from public.appointment_services aps join public.services sv on sv.id = aps.service_id where aps.appointment_id = a.id), '[]'::jsonb),
        'clinic', b.name,
        'with', st.full_name
      ) order by a.starts_at)
        from (select * from public.appointments
               where patient_id = v_patient and status in ('tentative', 'scheduled', 'confirmed', 'checked_in', 'engaged') and ends_at >= now()
               order by starts_at limit 20) a
        join public.branches b on b.id = a.branch_id
        left join public.staff_profiles st on st.id = a.staff_id), '[]'::jsonb),
    'packages', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', pi.id,
        'name', pi.name,
        'status', pi.status,
        'total', pi.total_sessions,
        'start_date', pi.start_date,
        'valid_till', pi.valid_till,
        'sessions', coalesce((
          select jsonb_agg(jsonb_build_object('seq', ps.seq, 'name', ps.name, 'planned_date', ps.planned_date, 'status', ps.status, 'completed_at', ps.completed_at) order by ps.seq)
            from public.package_instance_sessions ps where ps.instance_id = pi.id), '[]'::jsonb)
      ) order by pi.created_at)
        from public.package_instances pi
       where pi.patient_id = v_patient and pi.status <> 'cancelled'), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.portal_treatment_journey() from public, anon;
grant execute on function public.portal_treatment_journey() to authenticated;
