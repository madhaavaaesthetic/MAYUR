-- Registering a patient links enquiries from the same number even when the quote was already
-- accepted (enquiry "won" before registration is the normal order). Lost enquiries stay unlinked.
create or replace function app.patient_link_enquiries()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.phone is not null then
    update public.enquiries set patient_id = new.id
    where business_id = new.business_id and phone = new.phone and patient_id is null and status <> 'lost';
  end if;
  return null;
end;
$$;
revoke all on function app.patient_link_enquiries() from public, anon, authenticated;

-- Backfill won enquiries that missed the link.
update public.enquiries e set patient_id = p.id
from public.patients p
where e.patient_id is null and e.status = 'won' and e.phone is not null
  and p.business_id = e.business_id and p.phone = e.phone and p.is_active
  and p.id = (select p2.id from public.patients p2 where p2.business_id = e.business_id and p2.phone = e.phone and p2.is_active order by p2.created_at limit 1);
