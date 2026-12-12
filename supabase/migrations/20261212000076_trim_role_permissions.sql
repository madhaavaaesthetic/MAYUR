-- 12 Dec 2026: permission review. Remove grants a role doesn't need.
--   front_desk  appointments.delete  unused (cancelling is appointments.edit)
--   doctor      audits.view          quality audits are the Center Head's; a doctor still sees audits
--                                    they are responsible for (audits_select policy)
--   doctor      enquiries.edit       the counsellor works the pipeline; doctors forward with enquiries.create
delete from public.role_permissions
 where (role_key, module, action) in (
   ('front_desk', 'appointments', 'delete'),
   ('doctor', 'audits', 'view'),
   ('doctor', 'enquiries', 'edit')
 );
