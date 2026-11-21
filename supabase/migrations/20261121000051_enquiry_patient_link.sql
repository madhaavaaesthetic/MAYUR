-- 051 · Enquiry ↔ patient by phone: a new enquiry from a known number links to that patient, and
-- registering a patient links the open enquiries made from the same number.

create or replace function app.enquiry_link_patient()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.patient_id is null and new.phone is not null then
    select id into new.patient_id from public.patients
    where business_id = new.business_id and phone = new.phone and is_active order by created_at limit 1;
  end if;
  return new;
end;
$$;
create trigger enquiries_link_patient before insert on public.enquiries for each row execute function app.enquiry_link_patient();

create or replace function app.patient_link_enquiries()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.phone is not null then
    update public.enquiries set patient_id = new.id
    where business_id = new.business_id and phone = new.phone and patient_id is null and status not in ('won', 'lost');
  end if;
  return null;
end;
$$;
create trigger patients_link_enquiries after insert on public.patients for each row execute function app.patient_link_enquiries();

-- Quotations made before the patient existed follow the enquiry.
create or replace function app.enquiry_patient_to_quotes()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.patient_id is not null and old.patient_id is null then
    update public.quotations set patient_id = new.patient_id where enquiry_id = new.id and patient_id is null;
  end if;
  return null;
end;
$$;
create trigger enquiries_patient_to_quotes after update of patient_id on public.enquiries for each row execute function app.enquiry_patient_to_quotes();

revoke all on function app.enquiry_link_patient(), app.patient_link_enquiries(), app.enquiry_patient_to_quotes() from public, anon, authenticated;
