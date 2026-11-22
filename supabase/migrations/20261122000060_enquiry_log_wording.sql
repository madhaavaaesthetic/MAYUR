-- Enquiry log lines in plain words: "Enquiry received (Instagram)", "Stage: New → Contacted".
create or replace function app.enquiry_status_log()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  src text := case new.source
    when 'walk_in' then 'Walk-in' when 'call' then 'Phone call' when 'whatsapp' then 'WhatsApp'
    when 'instagram' then 'Instagram' when 'facebook' then 'Facebook' when 'google' then 'Google'
    when 'website' then 'Website' when 'referral' then 'Referral' else initcap(replace(new.source, '_', ' ')) end;
begin
  if tg_op = 'INSERT' then
    insert into public.enquiry_activities (enquiry_id, kind, text, by_staff_id) values (new.id, 'status', 'Enquiry received (' || src || ')', app.staff_id());
    if new.counsellor_id is not null and new.counsellor_id is distinct from app.staff_id() then
      perform app.notify_staff(array[new.counsellor_id], 'enquiry', 'New enquiry: ' || new.name, left(new.interest, 140), '/enquiries/' || new.id);
    end if;
  elsif new.status is distinct from old.status then
    insert into public.enquiry_activities (enquiry_id, kind, text, by_staff_id)
    values (new.id, 'status', 'Stage: ' || initcap(old.status) || ' → ' || initcap(new.status) || coalesce(' (' || nullif(trim(new.lost_reason), '') || ')', ''), app.staff_id());
    new.closed_at := case when new.status in ('won', 'lost') then now() end;
  end if;
  if tg_op = 'UPDATE' and new.counsellor_id is distinct from old.counsellor_id and new.counsellor_id is not null and new.counsellor_id is distinct from app.staff_id() then
    perform app.notify_staff(array[new.counsellor_id], 'enquiry', 'Enquiry assigned to you: ' || new.name, left(new.interest, 140), '/enquiries/' || new.id);
  end if;
  return new;
end;
$function$;
