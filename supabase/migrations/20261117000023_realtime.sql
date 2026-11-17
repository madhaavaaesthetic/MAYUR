-- 023 · Live updates. Publish the tables whose changes the open screens react to.
-- Supabase Realtime delivers postgres_changes only to subscribers whose RLS SELECT policy
-- allows the row, so staff only hear about their branches and patients only about themselves.

alter publication supabase_realtime add table public.appointments, public.patients;
