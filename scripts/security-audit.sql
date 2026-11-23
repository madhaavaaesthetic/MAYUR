-- MAYUR security audit (M8). Read-only. Run in the Supabase SQL editor (or MCP execute_sql) before each release.
-- Every row should come back empty / as noted in docs/SECURITY.md.

-- 1. Tables without row level security (expect none).
select 'no_rls' as check, c.relname
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity;

-- 2. RLS on but no policy: must be server-only tables with no grant to authenticated/anon (counters, OTP, webhooks, tokens).
select 'rls_no_policy' as check, c.relname, has_table_privilege('authenticated', c.oid, 'select') as authenticated_can_select
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind in ('r', 'p') and c.relrowsecurity
  and not exists (select 1 from pg_policy p where p.polrelid = c.oid);

-- 3. Anything the anonymous role can read or write (expect none: the public website uses a server key).
select 'anon_table_access' as check, c.relname
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm')
  and (has_table_privilege('anon', c.oid, 'select') or has_table_privilege('anon', c.oid, 'insert')
       or has_table_privilege('anon', c.oid, 'update') or has_table_privilege('anon', c.oid, 'delete'));

-- 4. SECURITY DEFINER functions the anonymous role can execute (expect none).
select 'definer_anon_exec' as check, n.nspname || '.' || p.proname
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname in ('public', 'app') and p.prosecdef and has_function_privilege('anon', p.oid, 'execute');

-- 5. SECURITY DEFINER functions without a fixed search_path (expect none).
select 'definer_no_search_path' as check, n.nspname || '.' || p.proname
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname in ('public', 'app') and p.prosecdef and not coalesce(array_to_string(p.proconfig, ',') like '%search_path%', false);

-- 6. Public RPCs a signed-in user can call that show no permission / identity check in their body.
--    Review each hit by hand: many use app.billing_gate / app.stock_gate / app.package_gate helpers.
select 'rpc_review' as check, p.proname
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.prosecdef and has_function_privilege('authenticated', p.oid, 'execute')
  and p.prosrc !~ '(has_perm|patient_id\(\)|portal_self_id|staff_id\(\)|accessible_branch_ids|is_super_admin|staff_business_id|auth\.uid|_gate\()';

-- 7. Views that would bypass RLS (expect none: all views are security_invoker).
select 'view_not_invoker' as check, c.relname
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'v' and not coalesce(c.reloptions::text like '%security_invoker=true%', false);

-- 8. Public storage buckets (expect only shop-images).
select 'public_bucket' as check, id from storage.buckets where public;

-- 9. NULL-unsafe permission checks (expect none). For a caller who is not staff, app.staff_id(),
--    app.staff_business_id() and app.patient_id() are NULL; `if x <> app.staff_id() then raise` and
--    `if not (a = app.patient_id() or …) then raise` are then NULL and do NOT raise. Use
--    `is distinct from`, `coalesce(…, false)` or an explicit `app.staff_id() is null` guard instead.
select 'null_unsafe_check' as check, n.nspname || '.' || p.proname as fn, left(m[1], 160) as condition
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
cross join lateral regexp_matches(pg_get_functiondef(p.oid),
  '((?:if|elsif|when) [^;]*?(?:(?:<>|!=)\s*\(?\s*(?:select\s+)?app\.(?:staff_id|staff_business_id|patient_id|portal_self_id|staff_role)\(\)|app\.(?:staff_id|staff_business_id|patient_id|portal_self_id|staff_role)\(\)\s*(?:<>|!=)|not\s*\([^;]*?app\.(?:staff_id|staff_business_id|patient_id|portal_self_id|staff_role)\(\))[^;]*?then)',
  'gi') as m
where n.nspname in ('public', 'app') and p.prokind = 'f';

-- 10. Supabase Auth: public sign-up should be OFF (all logins are created server-side). Check in the
--     dashboard (Authentication → Sign In / Providers → "Allow new users to sign up") or
--     GET <project>/auth/v1/settings → "disable_signup": true.
