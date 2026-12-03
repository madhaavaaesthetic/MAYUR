-- 3 Dec 2026: security test findings.
--
-- 1. HR (payroll.edit) could set their own salary and edit their own payslip. Nobody but a super admin
--    may now change their own pay.
-- 2. Booking, billing or taking a payment for a patient links the patient to that branch
--    (patient_branch_link triggers), which opens the whole record to the branch. Staff could do that for a
--    patient they can't see, if they knew the patient's id. Staff may now only book / bill / take payments
--    for patients visible to them. Writes from the server without a staff session (portal, website
--    booking API) are unchanged.
--
-- The stored function sources use CRLF line endings, so every patch anchors on a single line and checks
-- that it applied.

create or replace function pg_temp.patch(p_fn regprocedure, p_anchor text, p_new text, p_marker text)
returns void language plpgsql as $$
declare def text := pg_get_functiondef(p_fn);
begin
  if position(p_marker in def) > 0 then return; end if;  -- already applied
  if (length(def) - length(replace(def, p_anchor, ''))) / length(p_anchor) <> 1 then
    raise exception '%: anchor not found exactly once', p_fn;
  end if;
  execute replace(def, p_anchor, p_new);
  if position(p_marker in pg_get_functiondef(p_fn)) = 0 then raise exception '%: patch did not apply', p_fn; end if;
end $$;

-- ───────────── 1. Own salary / own payslip ─────────────
select pg_temp.patch('public.set_staff_salary(uuid, jsonb)',
  'v_by := app.payroll_gate(s.home_branch_id, ''edit'');',
  'v_by := app.payroll_gate(s.home_branch_id, ''edit'');' || chr(10) ||
  '  if s.id = app.staff_id() and not app.is_super_admin() then raise exception ''You can''''t set your own salary. Ask a super admin.'' using errcode = ''42501''; end if;',
  'You can''''t set your own salary');

select pg_temp.patch('public.update_payslip(uuid, jsonb)',
  'perform app.payroll_gate(s.branch_id, ''edit'');',
  'perform app.payroll_gate(s.branch_id, ''edit'');' || chr(10) ||
  '  if s.staff_id = app.staff_id() and not app.is_super_admin() then raise exception ''You can''''t change your own payslip. Ask a super admin.'' using errcode = ''42501''; end if;',
  'You can''''t change your own payslip');

-- ───────────── 2. Only patients you can see ─────────────
-- Each function has: if not exists (… patient in this business …) then raise 'Patient not found…'; end if;
-- An elsif on the same if adds the visibility check (staff sessions only).
select pg_temp.patch('public.create_invoice(jsonb, jsonb)',
  'raise exception ''Patient not found in this business'';',
  'raise exception ''Patient not found in this business'';' || chr(10) ||
  '  elsif app.staff_id() is not null and not app.patient_visible(v_patient) then' || chr(10) ||
  '    raise exception ''This patient isn''''t shared with your branch'' using errcode = ''42501'';',
  'This patient isn''''t shared with your branch');

select pg_temp.patch('public.record_payment(uuid, uuid, uuid, jsonb, timestamptz, text)',
  'raise exception ''Patient not found in this business'';',
  'raise exception ''Patient not found in this business'';' || chr(10) ||
  '  elsif app.staff_id() is not null and not app.patient_visible(p_patient) then' || chr(10) ||
  '    raise exception ''This patient isn''''t shared with your branch'' using errcode = ''42501'';',
  'This patient isn''''t shared with your branch');

select pg_temp.patch('public.register_payment_link(uuid, uuid, uuid, bigint, text, text, text)',
  'raise exception ''Patient not found in this business'';',
  'raise exception ''Patient not found in this business'';' || chr(10) ||
  '  elsif app.staff_id() is not null and not app.patient_visible(p_patient) then' || chr(10) ||
  '    raise exception ''This patient isn''''t shared with your branch'' using errcode = ''42501'';',
  'This patient isn''''t shared with your branch');

-- Appointments are inserted by staff directly (book_appointment runs as the caller), so the check goes in
-- the insert policy. Guest bookings (no patient) are unaffected.
drop policy appointments_insert on public.appointments;
create policy appointments_insert on public.appointments for insert to authenticated
  with check (
    (select app.has_perm('appointments', 'create'))
    and business_id = (select app.staff_business_id())
    and branch_id in (select app.accessible_branch_ids())
    and (patient_id is null or app.patient_visible(patient_id))
  );
