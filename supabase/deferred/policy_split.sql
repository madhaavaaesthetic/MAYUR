-- DEFERRED (2026-11-17): the Supabase MCP auto-declines SQL containing DROP POLICY in this environment.
-- Pure performance optimisation; current policies are correct. Apply via the Supabase SQL Editor when convenient,
-- then move this file back into migrations/ with a new timestamp.
-- 018 · Policy restructure (advisor: multiple permissive policies). No change to who can do what —
-- conditions are copied verbatim from the applied policies:
--   1. `for all` write policies also act as SELECT policies, so every read evaluated two
--      permissive policies. Split each into insert / update / delete.
--   2. Merge the paired staff + self SELECT policies (patients, patient_family, data_requests) into one.
-- Contains DROP POLICY, so the Supabase MCP asks for confirmation before applying.

-- ───────────── 1. Split `for all` write policies ─────────────

-- Branch-scoped config tables: settings.edit in an accessible branch.
drop policy rooms_write on public.rooms;
create policy rooms_insert on public.rooms for insert to authenticated
  with check ((select app.has_perm('settings', 'edit')) and branch_id in (select app.accessible_branch_ids()));
create policy rooms_update on public.rooms for update to authenticated
  using ((select app.has_perm('settings', 'edit')) and branch_id in (select app.accessible_branch_ids()))
  with check ((select app.has_perm('settings', 'edit')) and branch_id in (select app.accessible_branch_ids()));
create policy rooms_delete on public.rooms for delete to authenticated
  using ((select app.has_perm('settings', 'edit')) and branch_id in (select app.accessible_branch_ids()));

drop policy equipment_write on public.equipment;
create policy equipment_insert on public.equipment for insert to authenticated
  with check ((select app.has_perm('settings', 'edit')) and branch_id in (select app.accessible_branch_ids()));
create policy equipment_update on public.equipment for update to authenticated
  using ((select app.has_perm('settings', 'edit')) and branch_id in (select app.accessible_branch_ids()))
  with check ((select app.has_perm('settings', 'edit')) and branch_id in (select app.accessible_branch_ids()));
create policy equipment_delete on public.equipment for delete to authenticated
  using ((select app.has_perm('settings', 'edit')) and branch_id in (select app.accessible_branch_ids()));

drop policy working_hours_write on public.working_hours;
create policy working_hours_insert on public.working_hours for insert to authenticated
  with check ((select app.has_perm('settings', 'edit')) and branch_id in (select app.accessible_branch_ids()));
create policy working_hours_update on public.working_hours for update to authenticated
  using ((select app.has_perm('settings', 'edit')) and branch_id in (select app.accessible_branch_ids()))
  with check ((select app.has_perm('settings', 'edit')) and branch_id in (select app.accessible_branch_ids()));
create policy working_hours_delete on public.working_hours for delete to authenticated
  using ((select app.has_perm('settings', 'edit')) and branch_id in (select app.accessible_branch_ids()));

drop policy holidays_write on public.holidays;
create policy holidays_insert on public.holidays for insert to authenticated
  with check ((select app.has_perm('settings', 'edit')) and branch_id in (select app.accessible_branch_ids()));
create policy holidays_update on public.holidays for update to authenticated
  using ((select app.has_perm('settings', 'edit')) and branch_id in (select app.accessible_branch_ids()))
  with check ((select app.has_perm('settings', 'edit')) and branch_id in (select app.accessible_branch_ids()));
create policy holidays_delete on public.holidays for delete to authenticated
  using ((select app.has_perm('settings', 'edit')) and branch_id in (select app.accessible_branch_ids()));

-- Roles and the permission matrix: super admins only.
drop policy roles_write on public.roles;
create policy roles_insert on public.roles for insert to authenticated with check ((select app.is_super_admin()));
create policy roles_update on public.roles for update to authenticated
  using ((select app.is_super_admin())) with check ((select app.is_super_admin()));
create policy roles_delete on public.roles for delete to authenticated using ((select app.is_super_admin()));

drop policy role_permissions_write on public.role_permissions;
create policy role_permissions_insert on public.role_permissions for insert to authenticated
  with check ((select app.is_super_admin()));
create policy role_permissions_update on public.role_permissions for update to authenticated
  using ((select app.is_super_admin())) with check ((select app.is_super_admin()));
create policy role_permissions_delete on public.role_permissions for delete to authenticated
  using ((select app.is_super_admin()));

drop policy staff_branches_write on public.staff_branches;
create policy staff_branches_insert on public.staff_branches for insert to authenticated
  with check ((select app.has_perm('staff', 'edit')) and branch_id in (select app.accessible_branch_ids()));
create policy staff_branches_update on public.staff_branches for update to authenticated
  using ((select app.has_perm('staff', 'edit')) and branch_id in (select app.accessible_branch_ids()))
  with check ((select app.has_perm('staff', 'edit')) and branch_id in (select app.accessible_branch_ids()));
create policy staff_branches_delete on public.staff_branches for delete to authenticated
  using ((select app.has_perm('staff', 'edit')) and branch_id in (select app.accessible_branch_ids()));

-- Off days: your own, or staff homed in your branches with staff.edit.
drop policy staff_off_days_write on public.staff_off_days;
create policy staff_off_days_insert on public.staff_off_days for insert to authenticated
  with check (
    staff_id = (select app.staff_id())
    or ((select app.has_perm('staff', 'edit')) and exists (
      select 1 from public.staff_profiles sp
      where sp.id = staff_off_days.staff_id and sp.home_branch_id in (select app.accessible_branch_ids()))));
create policy staff_off_days_update on public.staff_off_days for update to authenticated
  using (
    staff_id = (select app.staff_id())
    or ((select app.has_perm('staff', 'edit')) and exists (
      select 1 from public.staff_profiles sp
      where sp.id = staff_off_days.staff_id and sp.home_branch_id in (select app.accessible_branch_ids()))))
  with check (
    staff_id = (select app.staff_id())
    or ((select app.has_perm('staff', 'edit')) and exists (
      select 1 from public.staff_profiles sp
      where sp.id = staff_off_days.staff_id and sp.home_branch_id in (select app.accessible_branch_ids()))));
create policy staff_off_days_delete on public.staff_off_days for delete to authenticated
  using (
    staff_id = (select app.staff_id())
    or ((select app.has_perm('staff', 'edit')) and exists (
      select 1 from public.staff_profiles sp
      where sp.id = staff_off_days.staff_id and sp.home_branch_id in (select app.accessible_branch_ids()))));

-- Business-level catalog tables: catalog.edit within your business.
drop policy service_categories_write on public.service_categories;
create policy service_categories_insert on public.service_categories for insert to authenticated
  with check (business_id = (select app.staff_business_id()) and (select app.has_perm('catalog', 'edit')));
create policy service_categories_update on public.service_categories for update to authenticated
  using (business_id = (select app.staff_business_id()) and (select app.has_perm('catalog', 'edit')))
  with check (business_id = (select app.staff_business_id()) and (select app.has_perm('catalog', 'edit')));
create policy service_categories_delete on public.service_categories for delete to authenticated
  using (business_id = (select app.staff_business_id()) and (select app.has_perm('catalog', 'edit')));

drop policy services_write on public.services;
create policy services_insert on public.services for insert to authenticated
  with check (business_id = (select app.staff_business_id()) and (select app.has_perm('catalog', 'edit')));
create policy services_update on public.services for update to authenticated
  using (business_id = (select app.staff_business_id()) and (select app.has_perm('catalog', 'edit')))
  with check (business_id = (select app.staff_business_id()) and (select app.has_perm('catalog', 'edit')));
create policy services_delete on public.services for delete to authenticated
  using (business_id = (select app.staff_business_id()) and (select app.has_perm('catalog', 'edit')));

drop policy body_parts_write on public.body_parts;
create policy body_parts_insert on public.body_parts for insert to authenticated
  with check (business_id = (select app.staff_business_id()) and (select app.has_perm('catalog', 'edit')));
create policy body_parts_update on public.body_parts for update to authenticated
  using (business_id = (select app.staff_business_id()) and (select app.has_perm('catalog', 'edit')))
  with check (business_id = (select app.staff_business_id()) and (select app.has_perm('catalog', 'edit')));
create policy body_parts_delete on public.body_parts for delete to authenticated
  using (business_id = (select app.staff_business_id()) and (select app.has_perm('catalog', 'edit')));

drop policy packages_write on public.packages;
create policy packages_insert on public.packages for insert to authenticated
  with check (business_id = (select app.staff_business_id()) and (select app.has_perm('catalog', 'edit')));
create policy packages_update on public.packages for update to authenticated
  using (business_id = (select app.staff_business_id()) and (select app.has_perm('catalog', 'edit')))
  with check (business_id = (select app.staff_business_id()) and (select app.has_perm('catalog', 'edit')));
create policy packages_delete on public.packages for delete to authenticated
  using (business_id = (select app.staff_business_id()) and (select app.has_perm('catalog', 'edit')));

drop policy discount_caps_write on public.discount_caps;
create policy discount_caps_insert on public.discount_caps for insert to authenticated
  with check (business_id = (select app.staff_business_id()) and (select app.is_super_admin()));
create policy discount_caps_update on public.discount_caps for update to authenticated
  using (business_id = (select app.staff_business_id()) and (select app.is_super_admin()))
  with check (business_id = (select app.staff_business_id()) and (select app.is_super_admin()));
create policy discount_caps_delete on public.discount_caps for delete to authenticated
  using (business_id = (select app.staff_business_id()) and (select app.is_super_admin()));

-- Branch price tables: catalog.edit in an accessible branch.
drop policy service_branch_prices_write on public.service_branch_prices;
create policy service_branch_prices_insert on public.service_branch_prices for insert to authenticated
  with check ((select app.has_perm('catalog', 'edit')) and branch_id in (select app.accessible_branch_ids()));
create policy service_branch_prices_update on public.service_branch_prices for update to authenticated
  using ((select app.has_perm('catalog', 'edit')) and branch_id in (select app.accessible_branch_ids()))
  with check ((select app.has_perm('catalog', 'edit')) and branch_id in (select app.accessible_branch_ids()));
create policy service_branch_prices_delete on public.service_branch_prices for delete to authenticated
  using ((select app.has_perm('catalog', 'edit')) and branch_id in (select app.accessible_branch_ids()));

drop policy package_branch_prices_write on public.package_branch_prices;
create policy package_branch_prices_insert on public.package_branch_prices for insert to authenticated
  with check ((select app.has_perm('catalog', 'edit')) and branch_id in (select app.accessible_branch_ids()));
create policy package_branch_prices_update on public.package_branch_prices for update to authenticated
  using ((select app.has_perm('catalog', 'edit')) and branch_id in (select app.accessible_branch_ids()))
  with check ((select app.has_perm('catalog', 'edit')) and branch_id in (select app.accessible_branch_ids()));
create policy package_branch_prices_delete on public.package_branch_prices for delete to authenticated
  using ((select app.has_perm('catalog', 'edit')) and branch_id in (select app.accessible_branch_ids()));

-- Room links: catalog.edit, room in an accessible branch.
drop policy service_rooms_write on public.service_rooms;
create policy service_rooms_insert on public.service_rooms for insert to authenticated
  with check ((select app.has_perm('catalog', 'edit')) and exists (select 1 from public.rooms r
    where r.id = service_rooms.room_id and r.branch_id in (select app.accessible_branch_ids())));
create policy service_rooms_update on public.service_rooms for update to authenticated
  using ((select app.has_perm('catalog', 'edit')) and exists (select 1 from public.rooms r
    where r.id = service_rooms.room_id and r.branch_id in (select app.accessible_branch_ids())))
  with check ((select app.has_perm('catalog', 'edit')) and exists (select 1 from public.rooms r
    where r.id = service_rooms.room_id and r.branch_id in (select app.accessible_branch_ids())));
create policy service_rooms_delete on public.service_rooms for delete to authenticated
  using ((select app.has_perm('catalog', 'edit')) and exists (select 1 from public.rooms r
    where r.id = service_rooms.room_id and r.branch_id in (select app.accessible_branch_ids())));

drop policy package_rooms_write on public.package_rooms;
create policy package_rooms_insert on public.package_rooms for insert to authenticated
  with check ((select app.has_perm('catalog', 'edit')) and exists (select 1 from public.rooms r
    where r.id = package_rooms.room_id and r.branch_id in (select app.accessible_branch_ids())));
create policy package_rooms_update on public.package_rooms for update to authenticated
  using ((select app.has_perm('catalog', 'edit')) and exists (select 1 from public.rooms r
    where r.id = package_rooms.room_id and r.branch_id in (select app.accessible_branch_ids())))
  with check ((select app.has_perm('catalog', 'edit')) and exists (select 1 from public.rooms r
    where r.id = package_rooms.room_id and r.branch_id in (select app.accessible_branch_ids())));
create policy package_rooms_delete on public.package_rooms for delete to authenticated
  using ((select app.has_perm('catalog', 'edit')) and exists (select 1 from public.rooms r
    where r.id = package_rooms.room_id and r.branch_id in (select app.accessible_branch_ids())));

-- Session plans follow their package's business.
drop policy package_session_templates_write on public.package_session_templates;
create policy package_session_templates_insert on public.package_session_templates for insert to authenticated
  with check ((select app.has_perm('catalog', 'edit')) and exists (select 1 from public.packages p
    where p.id = package_session_templates.package_id and p.business_id = (select app.staff_business_id())));
create policy package_session_templates_update on public.package_session_templates for update to authenticated
  using ((select app.has_perm('catalog', 'edit')) and exists (select 1 from public.packages p
    where p.id = package_session_templates.package_id and p.business_id = (select app.staff_business_id())))
  with check ((select app.has_perm('catalog', 'edit')) and exists (select 1 from public.packages p
    where p.id = package_session_templates.package_id and p.business_id = (select app.staff_business_id())));
create policy package_session_templates_delete on public.package_session_templates for delete to authenticated
  using ((select app.has_perm('catalog', 'edit')) and exists (select 1 from public.packages p
    where p.id = package_session_templates.package_id and p.business_id = (select app.staff_business_id())));

drop policy package_session_template_services_write on public.package_session_template_services;
create policy package_session_template_services_insert on public.package_session_template_services for insert to authenticated
  with check ((select app.has_perm('catalog', 'edit')) and exists (select 1 from public.package_session_templates t
    join public.packages p on p.id = t.package_id
    where t.id = package_session_template_services.template_id and p.business_id = (select app.staff_business_id())));
create policy package_session_template_services_update on public.package_session_template_services for update to authenticated
  using ((select app.has_perm('catalog', 'edit')) and exists (select 1 from public.package_session_templates t
    join public.packages p on p.id = t.package_id
    where t.id = package_session_template_services.template_id and p.business_id = (select app.staff_business_id())))
  with check ((select app.has_perm('catalog', 'edit')) and exists (select 1 from public.package_session_templates t
    join public.packages p on p.id = t.package_id
    where t.id = package_session_template_services.template_id and p.business_id = (select app.staff_business_id())));
create policy package_session_template_services_delete on public.package_session_template_services for delete to authenticated
  using ((select app.has_perm('catalog', 'edit')) and exists (select 1 from public.package_session_templates t
    join public.packages p on p.id = t.package_id
    where t.id = package_session_template_services.template_id and p.business_id = (select app.staff_business_id())));

-- Settings: business-wide = super admin; branch override = settings.edit in that branch.
drop policy settings_write on public.settings;
create policy settings_insert on public.settings for insert to authenticated
  with check (business_id = (select app.staff_business_id()) and (
    (select app.is_super_admin())
    or (branch_id is not null and branch_id in (select app.accessible_branch_ids())
        and (select app.has_perm('settings', 'edit')))));
create policy settings_update on public.settings for update to authenticated
  using (business_id = (select app.staff_business_id()) and (
    (select app.is_super_admin())
    or (branch_id is not null and branch_id in (select app.accessible_branch_ids())
        and (select app.has_perm('settings', 'edit')))))
  with check (business_id = (select app.staff_business_id()) and (
    (select app.is_super_admin())
    or (branch_id is not null and branch_id in (select app.accessible_branch_ids())
        and (select app.has_perm('settings', 'edit')))));
create policy settings_delete on public.settings for delete to authenticated
  using (business_id = (select app.staff_business_id()) and (
    (select app.is_super_admin())
    or (branch_id is not null and branch_id in (select app.accessible_branch_ids())
        and (select app.has_perm('settings', 'edit')))));

-- ───────────── 2. One SELECT policy per table for staff + portal patient ─────────────

drop policy patients_staff_select on public.patients;
drop policy patients_self_select on public.patients;
create policy patients_select on public.patients for select to authenticated
  using (
    (business_id = (select app.staff_business_id()) and (select app.has_perm('patients', 'view')))
    or portal_user_id = (select auth.uid())   -- portal: own record, read-only
  );

drop policy patient_family_staff_select on public.patient_family;
drop policy patient_family_self_select on public.patient_family;
drop policy patient_family_write on public.patient_family;
create policy patient_family_select on public.patient_family for select to authenticated
  using (
    ((select app.has_perm('patients', 'view')) and exists (
      select 1 from public.patients p
      where p.id = patient_family.patient_id and p.business_id = (select app.staff_business_id())))
    or patient_id = (select app.patient_id())
    or relative_patient_id = (select app.patient_id())
  );
create policy patient_family_insert on public.patient_family for insert to authenticated
  with check ((select app.has_perm('patients', 'edit')) and exists (
    select 1 from public.patients p
    where p.id = patient_family.patient_id and p.business_id = (select app.staff_business_id())));
create policy patient_family_update on public.patient_family for update to authenticated
  using ((select app.has_perm('patients', 'edit')) and exists (
    select 1 from public.patients p
    where p.id = patient_family.patient_id and p.business_id = (select app.staff_business_id())))
  with check ((select app.has_perm('patients', 'edit')) and exists (
    select 1 from public.patients p
    where p.id = patient_family.patient_id and p.business_id = (select app.staff_business_id())));
create policy patient_family_delete on public.patient_family for delete to authenticated
  using ((select app.has_perm('patients', 'edit')) and exists (
    select 1 from public.patients p
    where p.id = patient_family.patient_id and p.business_id = (select app.staff_business_id())));

-- DPDP requests: super admins of the patient's business manage them; patients see and raise their own.
drop policy data_requests_staff on public.data_requests;
drop policy data_requests_self_select on public.data_requests;
drop policy data_requests_self_insert on public.data_requests;
create policy data_requests_select on public.data_requests for select to authenticated
  using (
    ((select app.is_super_admin()) and exists (
      select 1 from public.patients p
      where p.id = data_requests.patient_id and p.business_id = (select app.staff_business_id())))
    or patient_id = (select app.patient_id())
  );
create policy data_requests_insert on public.data_requests for insert to authenticated
  with check (
    ((select app.is_super_admin()) and exists (
      select 1 from public.patients p
      where p.id = data_requests.patient_id and p.business_id = (select app.staff_business_id())))
    or (patient_id = (select app.patient_id()) and status = 'pending')
  );
create policy data_requests_update on public.data_requests for update to authenticated
  using ((select app.is_super_admin()) and exists (
    select 1 from public.patients p
    where p.id = data_requests.patient_id and p.business_id = (select app.staff_business_id())))
  with check ((select app.is_super_admin()) and exists (
    select 1 from public.patients p
    where p.id = data_requests.patient_id and p.business_id = (select app.staff_business_id())));
create policy data_requests_delete on public.data_requests for delete to authenticated
  using ((select app.is_super_admin()) and exists (
    select 1 from public.patients p
    where p.id = data_requests.patient_id and p.business_id = (select app.staff_business_id())));

