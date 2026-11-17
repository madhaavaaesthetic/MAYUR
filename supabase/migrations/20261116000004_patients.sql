-- 004 · Patients: master record shared across the business's branches.
-- Operational data (appointments, invoices, …) is branch-scoped in later migrations.
-- Reception registers the patient → trigger assigns the code (MAY-<BRANCH>-00001) → the
-- registered phone is the patient-portal login identity (OTP), so phone edits are restricted.

create table public.patients (
  id                    uuid primary key default app.uuid7(),
  business_id           uuid not null references public.businesses (id),
  code                  text not null unique,
  registered_branch_id  uuid not null references public.branches (id),
  full_name             text not null check (length(trim(full_name)) > 0),
  -- E.164. Null for dependents (children) who are reached through a guardian (patient_family).
  phone                 text check (phone is null or phone ~ '^\+[1-9][0-9]{7,14}$'),
  email                 text check (email is null or email = lower(email)),
  gender                text check (gender in ('female', 'male', 'other', 'undisclosed')),
  date_of_birth         date check (date_of_birth is null or date_of_birth <= current_date),
  profession            text,
  address               jsonb not null default '{}'::jsonb,
  source                text,
  referred_by           text,
  assigned_doctor_id    uuid references public.staff_profiles (id),
  tags                  text[] not null default '{}',
  notes                 text,
  is_active             boolean not null default true,
  portal_user_id        uuid unique references auth.users (id) on delete set null,
  created_by            uuid references public.staff_profiles (id),
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);

create unique index patients_business_phone_uniq on public.patients (business_id, phone) where phone is not null;
create index patients_business_idx on public.patients (business_id);
create index patients_name_trgm on public.patients using gin (full_name extensions.gin_trgm_ops);
create index patients_phone_prefix on public.patients (phone text_pattern_ops);
create index patients_tags_gin on public.patients using gin (tags);

create table public.patient_family (
  patient_id          uuid not null references public.patients (id) on delete cascade,
  relative_patient_id uuid not null references public.patients (id) on delete cascade,
  relation            text not null,
  is_guardian         boolean not null default false,
  created_at          timestamptz not null default now(),
  primary key (patient_id, relative_patient_id),
  check (patient_id <> relative_patient_id)
);

-- Per-branch counters behind patient codes. Only the trigger writes here.
create table public.patient_code_counters (
  branch_id   uuid primary key references public.branches (id),
  next_value  integer not null default 1
);

-- Portal: the patient row linked to the signed-in portal user.
create or replace function app.patient_id()
returns uuid language sql stable security definer set search_path = '' as $$
  select p.id from public.patients p
  where p.portal_user_id = auth.uid() and p.is_active
$$;
revoke all on function app.patient_id() from public, anon;
grant execute on function app.patient_id() to authenticated, service_role;

create or replace function app.patients_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_branch_code text;
  v_business_id uuid;
  v_seq integer;
begin
  if tg_op = 'INSERT' then
    select b.code, b.business_id into v_branch_code, v_business_id
    from public.branches b where b.id = new.registered_branch_id;

    if v_branch_code is null then
      raise exception 'Unknown registered_branch_id %', new.registered_branch_id;
    end if;
    if new.business_id <> v_business_id then
      raise exception 'registered_branch_id belongs to a different business';
    end if;

    insert into public.patient_code_counters (branch_id) values (new.registered_branch_id)
      on conflict (branch_id) do nothing;
    update public.patient_code_counters
      set next_value = next_value + 1
      where branch_id = new.registered_branch_id
      returning next_value - 1 into v_seq;

    new.code := 'MAY-' || v_branch_code || '-' || lpad(v_seq::text, 5, '0');
    -- Signed-in staff are always recorded as the creator; server jobs may pass their own value.
    new.created_by := coalesce(app.staff_id(), new.created_by);
  else
    if new.code is distinct from old.code then
      raise exception 'Patient code cannot be changed';
    end if;
    if new.registered_branch_id is distinct from old.registered_branch_id then
      raise exception 'Registered branch cannot be changed';
    end if;
    -- Phone is the portal login identity. Signed-in staff need patients.change_phone;
    -- server-side jobs (no auth.uid()) are allowed.
    if new.phone is distinct from old.phone
       and auth.uid() is not null
       and not app.has_perm('patients', 'change_phone') then
      raise exception 'Changing a patient''s phone number needs the patients.change_phone permission'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

create trigger patients_before_write before insert or update on public.patients
  for each row execute function app.patients_before_write();
create trigger patients_updated_at before update on public.patients
  for each row execute function app.set_updated_at();

-- ───────────── Grants & RLS ─────────────

revoke all on public.patients, public.patient_family, public.patient_code_counters from anon;
revoke all on public.patient_code_counters from authenticated;
grant select, insert, update, delete on public.patients, public.patient_family to authenticated;

alter table public.patients enable row level security;
alter table public.patient_family enable row level security;
alter table public.patient_code_counters enable row level security;  -- no policies: trigger-only

create policy patients_staff_select on public.patients for select to authenticated
  using (business_id = (select app.staff_business_id()) and (select app.has_perm('patients', 'view')));
-- Portal: a patient sees their own record (read-only; edits go through reception).
create policy patients_self_select on public.patients for select to authenticated
  using (portal_user_id = (select auth.uid()));

create policy patients_insert on public.patients for insert to authenticated
  with check (
    (select app.has_perm('patients', 'create'))
    and business_id = (select app.staff_business_id())
    and registered_branch_id in (select app.accessible_branch_ids())
  );
create policy patients_update on public.patients for update to authenticated
  using (business_id = (select app.staff_business_id()) and (select app.has_perm('patients', 'edit')))
  with check (business_id = (select app.staff_business_id()));
-- Hard delete is super-admin only (DPDP erasure); normal flow is is_active = false.
create policy patients_delete on public.patients for delete to authenticated
  using ((select app.is_super_admin()) and business_id = (select app.staff_business_id()));

create policy patient_family_staff_select on public.patient_family for select to authenticated
  using (exists (
    select 1 from public.patients p
    where p.id = patient_family.patient_id and p.business_id = (select app.staff_business_id())
  ) and (select app.has_perm('patients', 'view')));
create policy patient_family_self_select on public.patient_family for select to authenticated
  using (patient_id = (select app.patient_id()) or relative_patient_id = (select app.patient_id()));
create policy patient_family_write on public.patient_family for all to authenticated
  using ((select app.has_perm('patients', 'edit')) and exists (
    select 1 from public.patients p
    where p.id = patient_family.patient_id and p.business_id = (select app.staff_business_id())
  ))
  with check ((select app.has_perm('patients', 'edit')) and exists (
    select 1 from public.patients p
    where p.id = patient_family.patient_id and p.business_id = (select app.staff_business_id())
  ));
