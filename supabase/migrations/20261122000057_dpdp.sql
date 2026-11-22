-- 057 · M8 DPDP (Digital Personal Data Protection Act 2023): data export for the patient or staff, erasure by
-- anonymisation (financial records kept for GST / income-tax retention, clinical records kept for medical-record
-- retention but no longer identify the person), request alerts to super admins.

/** Everything MAYUR holds about one patient, as JSON. The patient themself (portal) or super admin / patients.export staff. */
create or replace function public.patient_data_export(p_patient uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  p public.patients;
begin
  select * into p from public.patients where id = p_patient;
  if p.id is null then raise exception 'Patient not found'; end if;
  if not (p_patient = app.patient_id()
          or (p.business_id = app.staff_business_id() and (app.is_super_admin() or app.has_perm('patients', 'export')))) then
    raise exception 'You can''t export this record' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'generated_at', now(),
    'notice', 'Personal data held by ' || (select name from public.businesses where id = p.business_id) || ' about this patient (DPDP Act 2023).',
    'patient', jsonb_build_object('code', p.code, 'full_name', p.full_name, 'phone', p.phone, 'email', p.email, 'gender', p.gender,
      'date_of_birth', p.date_of_birth, 'profession', p.profession, 'address', p.address, 'source', p.source, 'referred_by', p.referred_by,
      'registered_branch', (select name from public.branches where id = p.registered_branch_id), 'registered_at', p.created_at,
      'medical_history', p.medical_history, 'medical_history_declared_at', p.medical_history_declared_at),
    'family', coalesce((select jsonb_agg(jsonb_build_object('relation', f.relation, 'name', r.full_name, 'code', r.code, 'guardian', f.is_guardian))
      from public.patient_family f join public.patients r on r.id = f.relative_patient_id where f.patient_id = p.id), '[]'::jsonb),
    'appointments', coalesce((select jsonb_agg(jsonb_build_object('ref', a.ref, 'starts_at', a.starts_at, 'status', a.status, 'type', a.type,
        'branch', b.name, 'services', (select jsonb_agg(s.name) from public.appointment_services x join public.services s on s.id = x.service_id where x.appointment_id = a.id))
      order by a.starts_at) from public.appointments a join public.branches b on b.id = a.branch_id where a.patient_id = p.id), '[]'::jsonb),
    'consultations', coalesce((select jsonb_agg(jsonb_build_object('date', c.created_at, 'chief_complaint', c.chief_complaint, 'diagnosis', c.diagnosis,
        'advice', c.advice, 'follow_up_date', c.follow_up_date, 'findings', c.data) order by c.created_at) from public.consultations c where c.patient_id = p.id), '[]'::jsonb),
    'prescriptions', coalesce((select jsonb_agg(jsonb_build_object('date', r.created_at, 'items', r.items, 'notes', r.notes) order by r.created_at)
      from public.prescriptions r where r.patient_id = p.id), '[]'::jsonb),
    'treatments', coalesce((select jsonb_agg(jsonb_build_object('date', t.performed_at, 'procedure', t.procedure_name, 'performed_by', t.performer_name,
        'parameters', t.parameters, 'observations', t.observations, 'aftercare', t.aftercare, 'follow_up_date', t.follow_up_date) order by t.performed_at)
      from public.treatment_records t where t.patient_id = p.id), '[]'::jsonb),
    'packages', coalesce((select jsonb_agg(jsonb_build_object('name', i.name, 'status', i.status, 'price_paise', i.price_paise, 'start_date', i.start_date,
        'sessions', (select jsonb_agg(jsonb_build_object('seq', s.seq, 'name', s.name, 'status', s.status, 'completed_at', s.completed_at) order by s.seq)
                     from public.package_instance_sessions s where s.instance_id = i.id)))
      from public.package_instances i where i.patient_id = p.id), '[]'::jsonb),
    'invoices', coalesce((select jsonb_agg(jsonb_build_object('number', v.number, 'date', v.invoice_date, 'status', v.status, 'total_paise', v.total_paise,
        'paid_paise', v.amount_paid_paise, 'balance_paise', v.balance_paise,
        'items', (select jsonb_agg(jsonb_build_object('description', it.description, 'qty', it.qty, 'total_paise', it.total_paise)) from public.invoice_items it where it.invoice_id = v.id))
      order by v.invoice_date) from public.invoices v where v.patient_id = p.id), '[]'::jsonb),
    'payments', coalesce((select jsonb_agg(jsonb_build_object('receipt', y.receipt_number, 'date', y.received_at, 'amount_paise', y.amount_paise, 'status', y.status) order by y.received_at)
      from public.payments y where y.patient_id = p.id), '[]'::jsonb),
    'wallet', coalesce((select jsonb_agg(jsonb_build_object('date', w.created_at, 'kind', w.kind, 'amount_paise', w.amount_paise, 'remarks', w.remarks) order by w.created_at)
      from public.wallet_transactions w where w.patient_id = p.id), '[]'::jsonb),
    'consents', coalesce((select jsonb_agg(jsonb_build_object('form', d.title, 'version', d.version, 'accepted_at', ca.accepted_at, 'method', ca.method, 'signed_by', ca.signer_name))
      from public.consent_acceptances ca join public.consent_documents d on d.id = ca.consent_document_id where ca.patient_id = p.id), '[]'::jsonb),
    'photos', coalesce((select jsonb_agg(jsonb_build_object('taken_at', ph.taken_at, 'kind', ph.kind, 'angle', ph.angle, 'caption', ph.caption))
      from public.photos ph where ph.patient_id = p.id and ph.is_active), '[]'::jsonb),
    'feedback', coalesce((select jsonb_agg(jsonb_build_object('date', f.created_at, 'rating', f.rating, 'comments', f.comments)) from public.patient_feedback f where f.patient_id = p.id), '[]'::jsonb),
    'enquiries', coalesce((select jsonb_agg(jsonb_build_object('date', e.created_at, 'interest', e.interest, 'status', e.status)) from public.enquiries e where e.patient_id = p.id), '[]'::jsonb),
    'shop_orders', coalesce((select jsonb_agg(jsonb_build_object('number', o.number, 'date', o.created_at, 'status', o.status, 'total_paise', o.total_paise)) from public.shop_orders o where o.patient_id = p.id), '[]'::jsonb),
    'data_requests', coalesce((select jsonb_agg(jsonb_build_object('kind', d.kind, 'status', d.status, 'requested_at', d.requested_at, 'resolved_at', d.resolved_at))
      from public.data_requests d where d.patient_id = p.id), '[]'::jsonb));
end;
$$;

/**
 * DPDP erasure by anonymisation (super admin). Refused while money is owed either way or a package is running.
 * Kept: invoices / payments (GST + income tax, 8 years), clinical records and signed consents (medical-record
 * retention), now attached to an anonymous record. Returns photo files and the portal login for the app to remove.
 */
create or replace function public.erase_patient(p_patient uuid, p_request uuid, p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  p public.patients;
  v_photos jsonb;
  v_user uuid;
begin
  if not app.is_super_admin() then raise exception 'Only a super admin can erase personal data' using errcode = '42501'; end if;
  select * into p from public.patients where id = p_patient for update;
  if p.id is null or p.business_id <> app.staff_business_id() then raise exception 'Patient not found'; end if;
  if length(trim(coalesce(p_reason, ''))) < 5 then raise exception 'Record the reason (e.g. the patient''s written request)' using errcode = '23514'; end if;
  if exists (select 1 from public.invoices where patient_id = p.id and status <> 'void' and balance_paise > 0) then
    raise exception 'The patient has unpaid bills; settle or write them off first' using errcode = '23514';
  end if;
  if coalesce((select balance_paise from public.wallets where patient_id = p.id), 0) > 0 then
    raise exception 'The patient has a wallet balance; refund it first' using errcode = '23514';
  end if;
  if exists (select 1 from public.package_instances where patient_id = p.id and status in ('active', 'paused')) then
    raise exception 'The patient has a running package; complete or discontinue it first' using errcode = '23514';
  end if;
  if exists (select 1 from public.appointments where patient_id = p.id and status in ('scheduled', 'confirmed', 'checked_in', 'engaged') and starts_at > now() - interval '1 day') then
    raise exception 'Cancel the patient''s upcoming appointments first' using errcode = '23514';
  end if;

  select coalesce(jsonb_agg(file_path), '[]'::jsonb) into v_photos from public.photos where patient_id = p.id;
  v_user := p.portal_user_id;

  update public.patients set full_name = 'Erased patient', phone = null, email = null, gender = null, date_of_birth = null, profession = null,
    address = '{}'::jsonb, referred_by = null, tags = '{}', notes = null, alert_note = null, medical_history = null, assigned_doctor_id = null,
    portal_user_id = null, is_active = false
  where id = p.id;
  update public.appointments set guest_name = null, guest_phone = null, notes = null where patient_id = p.id;
  update public.enquiries set name = 'Erased', phone = null, email = null, notes = null, interest = 'Erased (DPDP)' where patient_id = p.id;
  update public.complaints set complainant_name = 'Erased', complainant_phone = null where patient_id = p.id;
  update public.patient_feedback set comments = null where patient_id = p.id;
  update public.photos set is_active = false, caption = null where patient_id = p.id;
  update public.patient_notifications set read_at = coalesce(read_at, now()) where patient_id = p.id;
  update public.audit_logs set before = case when before is null then null else '{"redacted": "DPDP erasure"}'::jsonb end,
    after = case when after is null then null else '{"redacted": "DPDP erasure"}'::jsonb end
  where (table_name = 'patients' and row_id = p.id::text)
     or (table_name = 'enquiries' and row_id in (select id::text from public.enquiries where patient_id = p.id));

  if p_request is not null then
    update public.data_requests set status = 'done', resolved_at = now(), resolved_by = app.staff_id(),
      notes = coalesce(notes || E'\n', '') || 'Erased: ' || trim(p_reason)
    where id = p_request and patient_id = p.id;
  else
    insert into public.data_requests (patient_id, kind, status, notes, resolved_at, resolved_by)
    values (p.id, 'erasure', 'done', 'Erased: ' || trim(p_reason), now(), app.staff_id());
  end if;
  return jsonb_build_object('code', p.code, 'photos', v_photos, 'portal_user_id', v_user);
end;
$$;

create or replace function public.resolve_data_request(p_request uuid, p_status text, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not app.is_super_admin() then raise exception 'Only a super admin handles data requests' using errcode = '42501'; end if;
  if p_status not in ('in_progress', 'done', 'rejected') then raise exception 'Unknown status'; end if;
  if p_status = 'rejected' and length(trim(coalesce(p_note, ''))) < 5 then raise exception 'Give the reason for refusing' using errcode = '23514'; end if;
  update public.data_requests d set status = p_status, notes = coalesce(d.notes || E'\n', '') || coalesce(nullif(trim(p_note), ''), p_status),
    resolved_at = case when p_status in ('done', 'rejected') then now() end, resolved_by = app.staff_id()
  where d.id = p_request and exists (select 1 from public.patients x where x.id = d.patient_id and x.business_id = app.staff_business_id());
  perform app.notify_patient((select patient_id from public.data_requests where id = p_request),
    'Your data request was ' || case p_status when 'done' then 'completed' when 'rejected' then 'declined' else 'received and is in progress' end,
    nullif(trim(p_note), ''), '/p/me');
end;
$$;

-- A new request alerts the super admins (DPDP: respond within a reasonable time).
create or replace function app.data_requests_notify()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_admins uuid[];
begin
  select coalesce(array_agg(s.id), '{}') into v_admins from public.staff_profiles s join public.patients p on p.id = new.patient_id
  where s.business_id = p.business_id and s.role_key = 'super_admin' and s.is_active;
  perform app.notify_staff(v_admins, 'system', 'Data request (' || new.kind || '): ' || (select code from public.patients where id = new.patient_id),
    left(coalesce(new.notes, ''), 140), '/settings/data-requests');
  return null;
end;
$$;
create trigger data_requests_notify after insert on public.data_requests for each row when (new.status = 'pending') execute function app.data_requests_notify();

revoke all on function public.patient_data_export(uuid), public.erase_patient(uuid, uuid, text), public.resolve_data_request(uuid, text, text) from public, anon;
grant execute on function public.patient_data_export(uuid), public.erase_patient(uuid, uuid, text), public.resolve_data_request(uuid, text, text) to authenticated;
revoke all on function app.data_requests_notify() from public, anon, authenticated;
