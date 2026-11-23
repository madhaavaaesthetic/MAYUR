-- Security fix (pen-test 23 Nov 2026): permission checks that NULL could slip past.
--
-- For a caller who is not staff (a portal patient, or any account created through Supabase Auth
-- sign-up), app.staff_id() / app.staff_business_id() / app.patient_id() return NULL. In SQL,
-- `NULL = x`, `NULL <> x` and `not (NULL or false)` are all NULL, and `if NULL then raise` does
-- not raise. These checks therefore let such callers through:
--   patient_data_export  – full medical record of any patient (by id)
--   cancel_care_task / reassign_care_task – any task
--   decide_leave / decide_shift_change – approve/cancel any request; also staff without HR rights
--     for colleagues with no reporting manager (reports_to NULL)
--   complete_audit / update_observation – when the auditor / responsible person is unset
--   erase_patient, publish_consent_document, request_stock_transfer – business check skipped
--     (a later permission gate still stopped them; fixed for defence in depth)
-- Each condition is rewritten so that "unknown" means "refused" (coalesce(..., false) / is distinct from).
-- The patch edits the live definitions with exact text replacements and aborts if any text is missing.
-- All functions patched here have a single overload in schema public.

do $patch$
declare
  v_fn text;
  r record;
  def text;
begin
  create temp table _patch (ord serial, fname text, old text, new text) on commit drop;
  insert into _patch (fname, old, new) values
    -- patient_data_export
    ('patient_data_export', $q$if not (p_patient = app.patient_id()$q$, $q$if not coalesce(p_patient = app.patient_id()$q$),
    ('patient_data_export', $q$app.has_perm('patients', 'export')))) then$q$, $q$app.has_perm('patients', 'export'))), false) then$q$),
    -- care tasks
    ('cancel_care_task', $q$if not (v.created_by = app.staff_id() or app.has_perm('appointments', 'edit') or app.is_super_admin()) then$q$,
      $q$if app.staff_id() is null or not coalesce(v.created_by = app.staff_id() or app.has_perm('appointments', 'edit') or app.is_super_admin(), false) then$q$),
    ('reassign_care_task', $q$if not (v.created_by = app.staff_id() or app.has_perm('appointments', 'edit') or app.is_super_admin()) then$q$,
      $q$if app.staff_id() is null or not coalesce(v.created_by = app.staff_id() or app.has_perm('appointments', 'edit') or app.is_super_admin(), false) then$q$),
    -- leave
    ('decide_leave', $q$if r.id is null or r.business_id <> app.staff_business_id() then$q$,
      $q$if r.id is null or app.staff_id() is null or r.business_id is distinct from app.staff_business_id() then$q$),
    ('decide_leave', $q$if r.staff_id <> app.staff_id() then$q$, $q$if r.staff_id is distinct from app.staff_id() then$q$),
    ('decide_leave', $q$if not (app.has_perm('hr', 'approve') and (s.home_branch_id in (select app.accessible_branch_ids())) or s.reports_to = app.staff_id()) then$q$,
      $q$if not coalesce(app.has_perm('hr', 'approve') and (s.home_branch_id in (select app.accessible_branch_ids())) or s.reports_to = app.staff_id(), false) then$q$),
    -- shift change
    ('decide_shift_change', $q$if r.id is null or r.business_id <> app.staff_business_id() then$q$,
      $q$if r.id is null or app.staff_id() is null or r.business_id is distinct from app.staff_business_id() then$q$),
    ('decide_shift_change', $q$if r.staff_id <> app.staff_id() then$q$, $q$if r.staff_id is distinct from app.staff_id() then$q$),
    ('decide_shift_change', $q$elsif not ((app.has_perm('hr', 'approve') and s.home_branch_id in (select app.accessible_branch_ids())) or s.reports_to = app.staff_id()) or r.staff_id = app.staff_id() then$q$,
      $q$elsif not coalesce((app.has_perm('hr', 'approve') and s.home_branch_id in (select app.accessible_branch_ids())) or s.reports_to = app.staff_id(), false) or coalesce(r.staff_id = app.staff_id(), false) then$q$),
    -- audits
    ('complete_audit', $q$if a.auditor_id <> app.staff_id() and not app.has_perm('audits', 'edit') then$q$,
      $q$if app.staff_id() is null or (a.auditor_id is distinct from app.staff_id() and not app.has_perm('audits', 'edit')) then$q$),
    ('update_observation', $q$if o.responsible_id <> app.staff_id() and not app.has_perm('audits', 'edit') then$q$,
      $q$if app.staff_id() is null or (o.responsible_id is distinct from app.staff_id() and not app.has_perm('audits', 'edit')) then$q$),
    -- business checks (defence in depth)
    ('erase_patient', $q$if p.id is null or p.business_id <> app.staff_business_id() then$q$,
      $q$if p.id is null or p.business_id is distinct from app.staff_business_id() then$q$),
    ('publish_consent_document', $q$if v.id is null or v.business_id <> app.staff_business_id() then$q$,
      $q$if v.id is null or v.business_id is distinct from app.staff_business_id() then$q$),
    ('request_stock_transfer', $q$or v_business <> app.staff_business_id() then$q$,
      $q$or v_business is distinct from app.staff_business_id() then$q$);

  for v_fn in select distinct p.fname from _patch p loop
    select pg_get_functiondef(pr.oid) into def
      from pg_proc pr join pg_namespace n on n.oid = pr.pronamespace
     where n.nspname = 'public' and pr.proname = v_fn;
    if def is null then raise exception 'function % not found', v_fn; end if;
    for r in select old, new from _patch where _patch.fname = v_fn order by ord loop
      if position(r.old in def) = 0 then
        raise exception 'patch text not found in %: %', v_fn, left(r.old, 80);
      end if;
      def := replace(def, r.old, r.new);
    end loop;
    execute def;
  end loop;
end
$patch$;
