-- Client bootstrap (run once on the Mumbai project, 2026-11-17, via Supabase MCP execute_sql).
-- Not a migration: this is client data, kept here as a record of what was created.
--
-- Result: business 01a1e792-82c5-7acc-a986-48baab47c5c8, branch BAM 01a1e792-82c6-77ea-92b8-a0ec0f77405d.
-- Still to fill once the client confirms: branch state + GSTIN (decides CGST/SGST vs IGST),
-- full address, phone, email, working hours, rooms; then the owner's super_admin login.

with biz as (
  insert into public.businesses (name) values ('Madhaav Aesthetic') returning id
)
insert into public.branches (business_id, code, name, invoice_prefix, address, timezone)
select id, 'BAM', 'Berhampur', 'MAY/BAM', '{"city": "Berhampur"}'::jsonb, 'Asia/Kolkata' from biz;
