-- 24 Dec 2026: consultation-only visits are separate from treatment.
--
-- A consultation now records its outcome in sop.outcome:
--   'consult_only'  advice or medicines, no procedure: only identity, history and assessment are required;
--                   no treatment steps and no next step.
--   'treatment'     (or no outcome, e.g. older rows): the full Doctor SOP 4.1 checklist, unchanged.
-- Chief complaint, assessment/diagnosis and the medical-history declaration are required for both.

create or replace function app.consultation_sop_gate()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  k text;
  v_consult_only boolean := coalesce(new.sop->>'outcome', '') = 'consult_only';
  v_steps text[] := case when v_consult_only
    then array['identity_verified', 'history_reviewed', 'assessment_done']
    else array['identity_verified', 'history_reviewed', 'assessment_done', 'options_explained', 'risks_explained', 'contraindications_checked'] end;
begin
  if coalesce(trim(new.chief_complaint), '') = '' then raise exception 'Record the patient''s concern (chief complaint)' using errcode = '23514'; end if;
  foreach k in array v_steps loop
    if coalesce((new.sop->>k)::boolean, false) is not true then
      raise exception 'Consultation SOP step missing: %', replace(k, '_', ' ') using errcode = '23514';
    end if;
  end loop;
  if cardinality(new.diagnosis) = 0 and coalesce(trim(new.data->>'assessment'), '') = '' then
    raise exception 'Record the assessment or diagnosis' using errcode = '23514';
  end if;
  if not v_consult_only and new.follow_up_date is null and coalesce(trim(new.sop->>'next_step'), '') = '' then
    raise exception 'Schedule the treatment or a follow-up (next step)' using errcode = '23514';
  end if;
  if not exists (select 1 from public.patients where id = new.patient_id and medical_history_declared_at is not null) then
    raise exception 'The patient''s medical history declaration is missing. Complete it on the patient record first.' using errcode = '23514';
  end if;
  return new;
end;
$$;
