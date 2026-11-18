-- 032 · Session completion details (plan M4 step 3): body areas treated, notes, and an optional
-- patient sign-off by SMS OTP (OTP is the only SMS MAYUR sends). Default aesthetic/dermatology body
-- areas are seeded for each business (editable later). Additive only.

alter table public.package_instance_sessions
  add column body_part_ids uuid[] not null default '{}',
  add column signoff jsonb;   -- { phone_masked, verification_id, requested_at, verified_at }

-- Default body areas (parent → children). Codes are stable; names can be edited by the clinic.
with biz as (select id from public.businesses),
parents(code, name, sort) as (values
  ('FACE', 'Face', 1), ('SCALP', 'Scalp', 2), ('BEARD', 'Beard area', 3), ('NECK', 'Neck', 4),
  ('UNDERARMS', 'Underarms', 5), ('ARMS', 'Arms', 6), ('HANDS', 'Hands', 7), ('CHEST', 'Chest', 8),
  ('ABDOMEN', 'Abdomen', 9), ('BACK', 'Back', 10), ('BIKINI', 'Bikini line', 11), ('LEGS', 'Legs', 12), ('FEET', 'Feet', 13))
insert into public.body_parts (business_id, code, name, sort)
select biz.id, p.code, p.name, p.sort from biz cross join parents p
on conflict (business_id, code) do nothing;

with children(parent, code, name, sort) as (values
  ('FACE', 'FOREHEAD', 'Forehead', 1), ('FACE', 'GLABELLA', 'Glabella (between brows)', 2), ('FACE', 'CROWSFEET', 'Crow''s feet', 3),
  ('FACE', 'UNDEREYE', 'Under-eye', 4), ('FACE', 'CHEEKS', 'Cheeks', 5), ('FACE', 'NOSE', 'Nose', 6), ('FACE', 'UPPERLIP', 'Upper lip', 7),
  ('FACE', 'LIPS', 'Lips', 8), ('FACE', 'CHIN', 'Chin', 9), ('FACE', 'JAWLINE', 'Jawline', 10), ('FACE', 'FULLFACE', 'Full face', 11),
  ('SCALP', 'HAIRLINE', 'Frontal hairline', 1), ('SCALP', 'TEMPLES', 'Temples', 2), ('SCALP', 'MIDSCALP', 'Mid-scalp', 3),
  ('SCALP', 'CROWN', 'Crown / vertex', 4), ('SCALP', 'DONOR', 'Donor area (occipital)', 5), ('SCALP', 'FULLSCALP', 'Full scalp', 6),
  ('ARMS', 'FULLARMS', 'Full arms', 1), ('ARMS', 'HALFARMS', 'Half arms', 2),
  ('BACK', 'FULLBACK', 'Full back', 1), ('BACK', 'UPPERBACK', 'Upper back', 2),
  ('LEGS', 'FULLLEGS', 'Full legs', 1), ('LEGS', 'HALFLEGS', 'Half legs', 2))
insert into public.body_parts (business_id, parent_id, code, name, sort)
select p.business_id, p.id, c.code, c.name, c.sort
from children c join public.body_parts p on p.code = c.parent and p.parent_id is null
on conflict (business_id, code) do nothing;

insert into public.settings (business_id, branch_id, key, value)
select id, null, 'packages.signoff_otp', 'false'::jsonb from public.businesses
on conflict (business_id, branch_id, key) do nothing;

/** Server stores the OTP verification it started for a session's sign-off (so the code can't be checked against another phone). */
create or replace function public.start_session_signoff(p_session uuid, p_verification_id text, p_phone_masked text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_s public.package_instance_sessions;
begin
  select * into v_s from public.package_instance_sessions where id = p_session for update;
  if v_s.id is null then raise exception 'Session not found'; end if;
  perform app.package_gate(v_s.instance_id, 'appointments', 'edit');
  update public.package_instance_sessions
     set signoff = jsonb_build_object('verification_id', p_verification_id, 'phone_masked', p_phone_masked, 'requested_at', now())
   where id = p_session;
end;
$$;

/**
 * Records what was done in a session and completes it if it isn't already (it may have been completed
 * through its appointment). p_signed_off = true only after the server validated the stored OTP.
 */
create or replace function public.record_session_completion(p_session uuid, p_body_parts uuid[], p_note text, p_signed_off boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_s public.package_instance_sessions;
  v public.package_instances;
  v_parts uuid[];
begin
  select * into v_s from public.package_instance_sessions where id = p_session for update;
  if v_s.id is null then raise exception 'Session not found'; end if;
  v := app.package_gate(v_s.instance_id, 'appointments', 'edit');
  if v_s.status not in ('completed') and v.status <> 'active' then raise exception 'This package is %', v.status using errcode = '23514'; end if;
  if v_s.status = 'cancelled' then raise exception 'This session was cancelled' using errcode = '23514'; end if;
  select coalesce(array_agg(id), '{}') into v_parts from public.body_parts where id = any(coalesce(p_body_parts, '{}')) and business_id = v.business_id;
  if p_signed_off and (v_s.signoff is null or v_s.signoff->>'verification_id' is null) then
    raise exception 'No sign-off code was sent for this session' using errcode = '23514';
  end if;

  update public.package_instance_sessions
     set body_part_ids = v_parts,
         notes = coalesce(nullif(trim(p_note), ''), notes),
         signoff = case when p_signed_off then signoff || jsonb_build_object('verified_at', now(), 'verified_by', app.staff_id()) else signoff end,
         status = 'completed',
         completed_at = coalesce(completed_at, now()),
         completed_by = coalesce(completed_by, app.staff_id())
   where id = p_session;
  insert into public.package_adjustments (instance_id, kind, detail, by_staff_id)
  values (v.id, 'complete', jsonb_build_object('seq', v_s.seq, 'body_parts', cardinality(v_parts), 'signed_off', p_signed_off,
          'note', nullif(trim(p_note), ''), 'details_only', v_s.status = 'completed'), app.staff_id());
  perform app.package_refresh_status(v.id);
end;
$$;

revoke all on function public.start_session_signoff(uuid, text, text), public.record_session_completion(uuid, uuid[], text, boolean) from public, anon;
grant execute on function public.start_session_signoff(uuid, text, text), public.record_session_completion(uuid, uuid[], text, boolean) to authenticated;
