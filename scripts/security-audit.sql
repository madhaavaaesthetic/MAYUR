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
