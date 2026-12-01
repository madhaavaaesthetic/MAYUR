-- Branch isolation (1 Dec 2026): staff see only the clinics they work at.
--
-- Reported: a Center Head (branch_manager, home branch Thane West, no other branch assigned) could
-- see patients and staff of Berhampur and Bhiwadi. Cause: every branch-level table (appointments,
-- invoices, payments, consultations, stock, payroll …) was already filtered by
-- app.accessible_branch_ids(), but the tables that belong to a patient or a staff member rather than
-- a branch were filtered by business only:
--   patients, patient_family, wallets (+ wallet_transactions), photo_exports, clinical-photos files,
--   staff_profiles, staff_branches, staff_off_days, staff_checklists, staff_conduct_notes,
--   training_records, sop_acknowledgements, commission_payouts, staff_targets,
--   and the functions patient_data_export, adjust_wallet, start/tick_staff_checklist.
-- That affected every role except super admin (front desk, doctors, technicians … as well).
--
-- New rules (super admin is unchanged: everything, every branch):
--   Patient  – visible at the branch where they registered and at every branch where they have had an
--              appointment, invoice or shop order; a super admin can also share a patient with a branch.
--              Kept in public.patient_branches, filled by triggers.
--   Staff    – visible if their home branch or one of their extra branches is one of yours, if they
--              report to you, or if they are a super admin (names on approvals).
-- A branch is "yours" exactly as before: home branch + extra branches (staff_branches).
-- Registering a mobile number that already exists at another branch now says which branch, without
-- showing that patient (public.patient_phone_conflicts).

-- ───────────────────────── Patient ↔ branch links ─────────────────────────

create table public.patient_branches (
  patient_id  uuid not null references public.patients (id) on delete cascade,
  branch_id   uuid not null references public.branches (id) on delete cascade,
  source      text not null check (source in ('registered', 'appointment', 'invoice', 'order', 'shared')),
  added_by    uuid references public.staff_profiles (id) on delete set null,
  added_at    timestamptz not null default now(),
  primary key (patient_id, branch_id)
);
create index patient_branches_branch_idx on public.patient_branches (branch_id);

alter table public.patient_branches enable row level security;
revoke all on public.patient_branches from anon;
grant select on public.patient_branches to authenticated;
-- Written only by the triggers and set_patient_branch_share (security definer).

create or replace function app.link_patient_branch(p_patient uuid, p_branch uuid, p_source text)
returns void language sql security definer set search_path = '' as $$
  insert into public.patient_branches (patient_id, branch_id, source)
  select p_patient, p_branch, p_source
  where p_patient is not null and p_branch is not null
  on conflict (patient_id, branch_id) do nothing
$$;
revoke all on function app.link_patient_branch(uuid, uuid, text) from public, anon, authenticated;

create or replace function app.patient_branch_link_trg()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'patients' then
    perform app.link_patient_branch(new.id, new.registered_branch_id, 'registered');
  elsif tg_table_name = 'appointments' then
    perform app.link_patient_branch(new.patient_id, new.branch_id, 'appointment');
  elsif tg_table_name = 'invoices' then
    perform app.link_patient_branch(new.patient_id, new.branch_id, 'invoice');
  elsif tg_table_name = 'shop_orders' then
    perform app.link_patient_branch(new.patient_id, new.branch_id, 'order');
  end if;
  return null;
end;
$$;

create trigger patient_branch_link after insert or update of registered_branch_id on public.patients
  for each row execute function app.patient_branch_link_trg();
create trigger patient_branch_link after insert or update of patient_id, branch_id on public.appointments
  for each row execute function app.patient_branch_link_trg();
create trigger patient_branch_link after insert or update of patient_id, branch_id on public.invoices
  for each row execute function app.patient_branch_link_trg();
create trigger patient_branch_link after insert or update of patient_id, branch_id on public.shop_orders
  for each row execute function app.patient_branch_link_trg();

-- Backfill from what already exists.
insert into public.patient_branches (patient_id, branch_id, source)
select id, registered_branch_id, 'registered' from public.patients where registered_branch_id is not null
on conflict do nothing;
insert into public.patient_branches (patient_id, branch_id, source)
select distinct patient_id, branch_id, 'appointment' from public.appointments where patient_id is not null
on conflict do nothing;
insert into public.patient_branches (patient_id, branch_id, source)
select distinct patient_id, branch_id, 'invoice' from public.invoices
on conflict do nothing;
insert into public.patient_branches (patient_id, branch_id, source)
select distinct patient_id, branch_id, 'order' from public.shop_orders
on conflict do nothing;

-- ───────────────────────── Helpers ─────────────────────────

-- Patients the signed-in staff member may see (super admins: use is_super_admin() instead).
create or replace function app.visible_patient_ids()
returns setof uuid language sql stable security definer set search_path = '' as $$
  select distinct pb.patient_id from public.patient_branches pb
  where pb.branch_id in (select app.accessible_branch_ids())
$$;

create or replace function app.patient_visible(p_patient uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select app.staff_id() is not null and (
    app.is_super_admin()
    or exists (select 1 from public.patient_branches pb
               where pb.patient_id = p_patient and pb.branch_id in (select app.accessible_branch_ids())))
$$;

-- Staff the signed-in staff member may see.
create or replace function app.visible_staff_ids()
returns setof uuid language sql stable security definer set search_path = '' as $$
  select sp.id from public.staff_profiles sp
  where sp.business_id = app.staff_business_id()
    and (
      app.is_super_admin()
      or sp.id = app.staff_id()
      or sp.role_key = 'super_admin'
      or sp.reports_to = app.staff_id()
      or sp.home_branch_id in (select app.accessible_branch_ids())
      or exists (select 1 from public.staff_branches sb
                 where sb.staff_id = sp.id and sb.branch_id in (select app.accessible_branch_ids()))
    )
$$;

revoke all on function app.visible_patient_ids(), app.patient_visible(uuid), app.visible_staff_ids() from public, anon;
grant execute on function app.visible_patient_ids(), app.patient_visible(uuid), app.visible_staff_ids() to authenticated, service_role;

create policy patient_branches_select on public.patient_branches for select to authenticated
  using ((select app.is_super_admin()) or branch_id in (select app.accessible_branch_ids()));

-- ───────────────────────── Patients and patient-owned tables ─────────────────────────

drop policy patients_staff_select on public.patients;
create policy patients_staff_select on public.patients for select to authenticated
  using (
    business_id = (select app.staff_business_id())
    and (select app.has_perm('patients', 'view'))
    and ((select app.is_super_admin()) or id in (select app.visible_patient_ids()))
  );

drop policy patients_update on public.patients;
create policy patients_update on public.patients for update to authenticated
  using (
    business_id = (select app.staff_business_id())
    and (select app.has_perm('patients', 'edit'))
    and ((select app.is_super_admin()) or id in (select app.visible_patient_ids()))
  )
  with check (
    business_id = (select app.staff_business_id())
    and ((select app.is_super_admin()) or id in (select app.visible_patient_ids()))
  );

drop policy patient_family_staff_select on public.patient_family;
create policy patient_family_staff_select on public.patient_family for select to authenticated
  using (
    (select app.has_perm('patients', 'view'))
    and exists (select 1 from public.patients p
                where p.id = patient_family.patient_id and p.business_id = (select app.staff_business_id()))
    and ((select app.is_super_admin()) or patient_id in (select app.visible_patient_ids()))
  );

drop policy patient_family_write on public.patient_family;
create policy patient_family_write on public.patient_family for all to authenticated
  using (
    (select app.has_perm('patients', 'edit'))
    and exists (select 1 from public.patients p
                where p.id = patient_family.patient_id and p.business_id = (select app.staff_business_id()))
    and ((select app.is_super_admin()) or patient_id in (select app.visible_patient_ids()))
  )
  with check (
    (select app.has_perm('patients', 'edit'))
    and exists (select 1 from public.patients p
                where p.id = patient_family.patient_id and p.business_id = (select app.staff_business_id()))
    and ((select app.is_super_admin())
         or (patient_id in (select app.visible_patient_ids()) and relative_patient_id in (select app.visible_patient_ids())))
  );

drop policy wallets_select on public.wallets;
create policy wallets_select on public.wallets for select to authenticated
  using (
    ((select app.has_perm('billing', 'view'))
      and business_id = (select app.staff_business_id())
      and ((select app.is_super_admin()) or patient_id in (select app.visible_patient_ids())))
    or patient_id = (select app.patient_id())
  );

drop policy photo_exports_select on public.photo_exports;
create policy photo_exports_select on public.photo_exports for select to authenticated
  using (
    business_id = (select app.staff_business_id())
    and (select app.has_perm('photos', 'view'))
    and ((select app.is_super_admin())
         or photo_id in (select ph.id from public.photos ph where ph.branch_id in (select app.accessible_branch_ids())))
  );

-- Photo files: readable only when the photo record is readable (same branch rule as the photos table).
-- The uploader may still read their own not-yet-recorded file, so a refused upload can be cleaned up.
create index if not exists photos_file_path_idx on public.photos (file_path);
drop policy clinical_photos_read on storage.objects;
create policy clinical_photos_read on storage.objects for select to authenticated
  using (
    bucket_id = 'clinical-photos'
    and (storage.foldername(name))[1] = (select app.staff_business_id())::text
    and (select app.has_perm('photos', 'view'))
    and (
      (select app.is_super_admin())
      or exists (select 1 from public.photos ph
                 where ph.file_path = objects.name and ph.branch_id in (select app.accessible_branch_ids()))
      or (owner = (select auth.uid()) and not exists (select 1 from public.photos ph where ph.file_path = objects.name))
    )
  );

-- ───────────────────────── Staff and HR tables ─────────────────────────

drop policy staff_profiles_select on public.staff_profiles;
create policy staff_profiles_select on public.staff_profiles for select to authenticated
  using (user_id = (select auth.uid()) or id in (select app.visible_staff_ids()));

drop policy staff_branches_select on public.staff_branches;
create policy staff_branches_select on public.staff_branches for select to authenticated
  using (staff_id in (select app.visible_staff_ids()));

drop policy staff_off_days_select on public.staff_off_days;
create policy staff_off_days_select on public.staff_off_days for select to authenticated
  using (staff_id in (select app.visible_staff_ids()));

drop policy staff_checklists_select on public.staff_checklists;
create policy staff_checklists_select on public.staff_checklists for select to authenticated
  using (
    business_id = (select app.staff_business_id())
    and (staff_id = (select app.staff_id())
         or (((select app.has_perm('hr', 'edit')) or (select app.has_perm('hr', 'approve')))
             and staff_id in (select app.visible_staff_ids())))
  );

drop policy staff_conduct_notes_select on public.staff_conduct_notes;
create policy staff_conduct_notes_select on public.staff_conduct_notes for select to authenticated
  using (
    business_id = (select app.staff_business_id())
    and (staff_id = (select app.staff_id())
         or ((select app.has_perm('hr', 'approve')) and staff_id in (select app.visible_staff_ids())))
  );

drop policy staff_conduct_notes_insert on public.staff_conduct_notes;
create policy staff_conduct_notes_insert on public.staff_conduct_notes for insert to authenticated
  with check (
    business_id = (select app.staff_business_id())
    and recorded_by = (select app.staff_id())
    and (select app.has_perm('hr', 'approve'))
    and staff_id in (select app.visible_staff_ids())
  );

drop policy training_records_select on public.training_records;
create policy training_records_select on public.training_records for select to authenticated
  using (
    business_id = (select app.staff_business_id())
    and (staff_id = (select app.staff_id())
         or (((select app.has_perm('hr', 'approve')) or (select app.has_perm('hr', 'edit')))
             and staff_id in (select app.visible_staff_ids())))
  );

drop policy training_records_insert on public.training_records;
create policy training_records_insert on public.training_records for insert to authenticated
  with check (
    business_id = (select app.staff_business_id())
    and recorded_by = (select app.staff_id())
    and (select app.has_perm('hr', 'edit'))
    and staff_id in (select app.visible_staff_ids())
  );

drop policy sop_acknowledgements_select on public.sop_acknowledgements;
create policy sop_acknowledgements_select on public.sop_acknowledgements for select to authenticated
  using (
    business_id = (select app.staff_business_id())
    and (staff_id = (select app.staff_id())
         or (((select app.has_perm('hr', 'approve')) or (select app.has_perm('hr', 'edit')))
             and staff_id in (select app.visible_staff_ids())))
  );

drop policy commission_payouts_select on public.commission_payouts;
create policy commission_payouts_select on public.commission_payouts for select to authenticated
  using (
    staff_id = (select app.staff_id())
    or (business_id = (select app.staff_business_id())
        and (select app.has_perm('commissions', 'view'))
        and staff_id in (select app.visible_staff_ids()))
  );

drop policy staff_targets_select on public.staff_targets;
create policy staff_targets_select on public.staff_targets for select to authenticated
  using (
    staff_id = (select app.staff_id())
    or (business_id = (select app.staff_business_id())
        and (select app.has_perm('commissions', 'view'))
        and staff_id in (select app.visible_staff_ids()))
  );

drop policy staff_targets_insert on public.staff_targets;
create policy staff_targets_insert on public.staff_targets for insert to authenticated
  with check (
    business_id = (select app.staff_business_id())
    and (select app.has_perm('commissions', 'edit'))
    and staff_id in (select app.visible_staff_ids())
  );

drop policy staff_targets_update on public.staff_targets;
create policy staff_targets_update on public.staff_targets for update to authenticated
  using (
    business_id = (select app.staff_business_id())
    and (select app.has_perm('commissions', 'edit'))
    and staff_id in (select app.visible_staff_ids())
  )
  with check (business_id = (select app.staff_business_id()) and staff_id in (select app.visible_staff_ids()));

-- ───────────────────────── Functions that bypass RLS ─────────────────────────
-- Same text-patch technique as migration 065: aborts if any expected text is missing.

do $patch$
declare
  v_fn text;
  r record;
  def text;
begin
  create temp table _patch (ord serial, fname text, old text, new text) on commit drop;
  insert into _patch (fname, old, new) values
    ('patient_data_export',
      $q$or app.has_perm('patients', 'export'))), false)$q$,
      $q$or (app.has_perm('patients', 'export') and app.patient_visible(p.id)))), false)$q$),
    ('adjust_wallet',
      $q$where id = p_patient and business_id = app.staff_business_id()) then$q$,
      $q$where id = p_patient and business_id = app.staff_business_id() and app.patient_visible(id)) then$q$),
    ('start_staff_checklist',
      $q$where id = p_staff and business_id = app.staff_business_id()) then$q$,
      $q$where id = p_staff and business_id = app.staff_business_id() and id in (select app.visible_staff_ids())) then$q$),
    ('tick_staff_checklist',
      $q$where id = p_checklist and business_id = app.staff_business_id() for update;$q$,
      $q$where id = p_checklist and business_id = app.staff_business_id() and staff_id in (select app.visible_staff_ids()) for update;$q$);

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

-- ───────────────────────── New functions ─────────────────────────

-- Which of these mobile numbers are already registered in the business. For patients the caller can't
-- see, only the branch name is returned (enough to say "registered at Berhampur"), never the patient.
create or replace function public.patient_phone_conflicts(p_phones text[])
returns table (phone text, patient_id uuid, code text, full_name text, branch_name text, visible boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if app.staff_id() is null
     or not coalesce(app.has_perm('patients', 'create') or app.has_perm('patients', 'edit'), false) then
    raise exception 'You don''t have permission to register patients' using errcode = '42501';
  end if;
  return query
    with mine as (select app.visible_patient_ids() as id)
    select p.phone,
           case when v.ok then p.id end,
           case when v.ok then p.code end,
           case when v.ok then p.full_name end,
           b.name,
           v.ok
    from public.patients p
    left join public.branches b on b.id = p.registered_branch_id
    cross join lateral (select (app.is_super_admin() or p.id in (select id from mine)) as ok) v
    where p.business_id = app.staff_business_id()
      and p.phone = any (p_phones[1:5000]);
end;
$$;

-- Super admin: let another branch see a patient (or stop sharing). Links made by a visit stay.
create or replace function public.set_patient_branch_share(p_patient uuid, p_branch uuid, p_shared boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not app.is_super_admin() then
    raise exception 'Only a super admin can share a patient with another branch' using errcode = '42501';
  end if;
  if not exists (select 1 from public.patients where id = p_patient and business_id = app.staff_business_id())
     or not exists (select 1 from public.branches where id = p_branch and business_id = app.staff_business_id()) then
    raise exception 'Patient or branch not found';
  end if;
  if p_shared then
    insert into public.patient_branches (patient_id, branch_id, source, added_by)
    values (p_patient, p_branch, 'shared', app.staff_id())
    on conflict (patient_id, branch_id) do nothing;
  else
    delete from public.patient_branches where patient_id = p_patient and branch_id = p_branch and source = 'shared';
  end if;
end;
$$;

revoke all on function public.patient_phone_conflicts(text[]), public.set_patient_branch_share(uuid, uuid, boolean) from public, anon;
grant execute on function public.patient_phone_conflicts(text[]), public.set_patient_branch_share(uuid, uuid, boolean) to authenticated;
