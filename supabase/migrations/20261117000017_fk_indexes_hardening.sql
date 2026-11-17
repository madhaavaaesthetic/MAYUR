-- 017 · Advisor fixes, additive part: 13 foreign-key indexes, lock Supabase's rls_auto_enable() out of the Data API,
-- and a placeholder default so patients.code is optional in generated insert types.
-- (The policy restructure that needs DROP POLICY lives in 018.)

-- ───────────── 3. Foreign-key indexes ─────────────

create index data_requests_resolved_by_idx on public.data_requests (resolved_by);
create index package_branch_prices_branch_idx on public.package_branch_prices (branch_id);
create index package_rooms_room_idx on public.package_rooms (room_id);
create index package_session_template_services_service_idx on public.package_session_template_services (service_id);
create index packages_category_idx on public.packages (category_id);
create index patient_family_relative_idx on public.patient_family (relative_patient_id);
create index patients_assigned_doctor_idx on public.patients (assigned_doctor_id);
create index patients_created_by_idx on public.patients (created_by);
create index patients_registered_branch_idx on public.patients (registered_branch_id);
create index service_rooms_room_idx on public.service_rooms (room_id);
create index services_requires_staff_role_idx on public.services (requires_staff_role);
create index settings_branch_idx on public.settings (branch_id);
create index staff_profiles_role_idx on public.staff_profiles (role_key);

-- ───────────── 4. Supabase helper not meant for the Data API ─────────────

revoke execute on function public.rls_auto_enable() from anon, authenticated, public;

-- ───────────── 5. Patient code is always assigned by the insert trigger ─────────────
-- A placeholder default makes `code` optional in the generated TypeScript insert type;
-- app.patients_before_write() overwrites it on every insert, so '' is never stored.

alter table public.patients alter column code set default '';
