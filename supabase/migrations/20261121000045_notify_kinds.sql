-- 045 · staff_notifications.kind only allows the task kinds + 'system'. Inventory and SOP notices
-- (stock_transfer, stock_request, equipment, issue, incident, complaint, feedback, audit, hr) are
-- stored as 'system' so they never fail the insert; title, body and link carry the meaning.
create or replace function app.notify_staff(p_recipients uuid[], p_kind text, p_title text, p_body text, p_link text)
returns void language sql security definer set search_path = '' as $$
  insert into public.staff_notifications (business_id, recipient_staff_id, kind, title, body, link)
  select s.business_id, s.id,
         case when p_kind in ('task_assigned', 'task_completed', 'task_cancelled', 'task_updated', 'system') then p_kind else 'system' end,
         p_title, p_body, p_link
  from public.staff_profiles s
  where s.id = any(p_recipients) and s.is_active and s.id is distinct from app.staff_id()
$$;
