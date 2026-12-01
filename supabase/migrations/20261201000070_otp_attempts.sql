-- OTP provider changed from Message Central to 2Factor (1 Dec 2026).
--
-- MAYUR now makes the 6-digit code itself; 2Factor only delivers the SMS (template OTP1). The code is
-- never stored: the verification id kept in portal_otp_requests / consent_otp_requests / package
-- session sign-off is a signed token (expiry + random nonce + HMAC of the code). Message Central used to
-- limit wrong guesses on its side; this table does it now, for every OTP flow: 5 guesses per code.
-- Server-only (service role). Rows older than a day are removed by the same function.

create table public.otp_attempts (
  nonce       text primary key check (length(nonce) between 16 and 64),
  attempts    smallint not null default 0,
  created_at  timestamptz not null default now()
);
alter table public.otp_attempts enable row level security;
revoke all on public.otp_attempts from public, anon, authenticated;
-- No policies: only the service role (which bypasses RLS) uses it, through the function below.

-- Counts one guess for this code and returns the total so far (1 = first guess).
create or replace function public.bump_otp_attempt(p_nonce text)
returns integer language plpgsql security definer set search_path = '' as $$
declare v integer;
begin
  delete from public.otp_attempts where created_at < now() - interval '1 day';
  insert into public.otp_attempts (nonce, attempts) values (p_nonce, 1)
  on conflict (nonce) do update set attempts = public.otp_attempts.attempts + 1
  returning attempts into v;
  return v;
end;
$$;
revoke all on function public.bump_otp_attempt(text) from public, anon, authenticated;
grant execute on function public.bump_otp_attempt(text) to service_role;
