-- 3 Dec 2026: part 7 of 072 (tasks go only to people who work at the task's branch) did not reach
-- create_care_task: its multi-line search text didn't match the stored function (line endings), so
-- replace() changed nothing. This anchors on a single line and fails loudly if the patch didn't land.
do $patch$
declare
  def text;
  anchor constant text := '  insert into public.care_tasks (business_id, branch_id, patient_id,';
begin
  select pg_get_functiondef('public.create_care_task(jsonb)'::regprocedure) into def;
  if position('works_at_branch' in def) > 0 then return; end if;  -- already patched
  if position(anchor in def) = 0 then raise exception 'create_care_task: anchor not found'; end if;
  def := replace(def, anchor,
    '  if p->>''assigned_staff_id'' is not null and not app.works_at_branch((p->>''assigned_staff_id'')::uuid, v_branch) then' || chr(10) ||
    '    raise exception ''That person doesn''''t work at this branch'' using errcode = ''23514'';' || chr(10) ||
    '  end if;' || chr(10) || chr(10) || anchor);
  execute def;
  if position('works_at_branch' in pg_get_functiondef('public.create_care_task(jsonb)'::regprocedure)) = 0 then
    raise exception 'create_care_task: patch did not apply';
  end if;
end
$patch$;
