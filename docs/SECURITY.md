# MAYUR security notes (M8 security pass, 22 Nov 2026)

Re-run `scripts/security-audit.sql` in the Supabase SQL editor before every release; every check should match the "expected" line below.

## Database (Supabase, project `fhvizzdeyxtbstxqhted`)

| Check | Result | Expected |
|---|---|---|
| Tables without row level security | none | none |
| RLS on, no policy | `patient_code_counters`, `appointment_ref_counters`, `appointment_ref_serials`, `document_series`, `inventory_series`, `quotation_series`, `shop_order_series`, `portal_otp_requests`, `razorpay_events`, `portal_active_profile`, `appointment_links` | server-only tables, no grants to `anon` / `authenticated` |
| Anything the `anon` role can read or write | none | none (website uses the server-side API key) |
| SECURITY DEFINER functions executable by `anon` | none (trigger functions revoked in migration 056) | none |
| SECURITY DEFINER without fixed `search_path` | none | none |
| Public RPCs without a permission / identity check | none (`*_gate()` helpers count as checks) | none |
| Views bypassing RLS | none (all `security_invoker`) | none |
| Public storage buckets | `shop-images` only | product photos only |

Patients reach only their own data through `app.patient_id()` (the signed-in patient, or a ward they are guardian of). Staff are limited by `app.has_perm(module, action)` and `app.accessible_branch_ids()`; the super admin has every permission.

## Application

- **Security headers** on every response (`proxy.ts`): HSTS, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy` (camera only for our pages), CSP `frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self' https://*.razorpay.com`.
- **OTP login** (patients): 3 codes / 15 min and 8 / day per phone, 12 / hour per IP, 5 guesses, 10-minute expiry; unknown numbers get the same screen and no SMS.
- **Webhooks**: Razorpay signature (HMAC-SHA256 on the raw body) and event-id dedupe. Website booking API: bearer key compared in constant time.
- **Signed file links** (clinical photos, SOP documents, plan images) expire after 1 hour.
- **Self-reschedule links**: 24 random bytes, stored only as a SHA-256 hash, valid until the visit starts, one visit each.
- **Secrets** live only in Worker secrets and the git-ignored `.env.local` / `business/credentials/`. Live Razorpay keys are not used in local development.
- **Dependencies**: `pnpm audit --prod` clean (vite ≥ 8.3.3 and fflate ≥ 0.7.5 pinned through `pnpm.overrides`). Re-run before each release.

## DPDP Act 2023

- Patients: portal → Me → My data (download everything as JSON; ask for correction or deletion).
- Staff: patient profile → Export data (super admin or `patients.export`); Settings → Data requests (super admin) to acknowledge, complete, decline or erase. Answer within 30 days; requests older than 20 days are flagged.
- Erasure anonymises the person (name, contacts, date of birth, address, medical history, photos, portal login, enquiry / complaint details, audit-log copies). Bills, payments, clinical records and signed consents are kept for legal retention under the anonymous record. Refused while money is owed either way, a package is running or a visit is upcoming.

## Pen-test checklist (before go-live)

1. Patient A cannot open patient B's pages, PDFs, prescriptions, orders or exports (change ids in URLs).
2. A patient session cannot reach `/dashboard` or any staff page; staff cannot reach `/p`.
3. Front desk cannot void invoices, approve discounts above the limit, close the day, see reports or incentives of others.
4. Expired / reused / tampered `/r/` links show "expired"; a moved visit can't be moved again inside the notice hours.
5. Webhook with a wrong signature is rejected (401) and changes nothing.
6. Uploads: only JPEG / PNG / WebP under the size limits are accepted.
7. Run `scripts/security-audit.sql` and `pnpm audit --prod`.
