# MAYUR — Implementation Guide

**Companion to:** `PRD.md` v1.1 (read it first — module specs live there; this file is *how to build*, the PRD is *what to build*).
**Purpose:** Every decision, convention, and step is written down so any future session can resume work without re-deriving context. Keep the Progress Tracker (§17) updated as steps complete.

---

## 0. How to use this document

- Steps are ordered. Do not skip phases; later phases assume earlier scaffolding exists.
- Checkboxes `[ ]` in §17 are the single source of truth for progress. Tick them as work lands.
- When a decision here conflicts with the PRD, the PRD wins for *scope*, this file wins for *technique*.
- When something is discovered mid-build (API quirk, changed decision), **record it in §16 (Decisions & Discoveries log)** immediately.

---

## 1. Phase 0 — Accounts, access & prerequisites

Everything below needs client (Madhaav) or developer accounts before coding starts.

1. **Cloudflare** account: Workers Paid plan (needed for cron + larger limits), R2 enabled. Add the production domain (or subdomain `app.madhaavclinic.com` / `mayur.madhaavclinic.com` — confirm with client).
2. **Supabase**: create two projects — `mayur-staging`, `mayur-prod` (region: `ap-south-1` Mumbai for data-residency + latency). Note project refs, anon keys, service-role keys.
3. **Message Central** (cpaas.messagecentral.com): account with **Verify/OTP only** (client decisions 2026-11-18: SMS is used only for OTP; no SMS notifications, no WhatsApp). Collect: `customerId`, auth token/key. Notifications go by email (Resend) and in-app/portal.
4. **Razorpay**: live + test keypairs, enable Payment Links API, set webhook secret. KYC under clinic's entity.
5. **Resend**: account, verify sending domain (`mail.madhaavclinic.com`), DKIM/SPF records via Cloudflare DNS.
6. **GitHub** repo: `mayur` (private). Default branch `main`, protected; feature branches + PRs.
7. Local tooling: Node 22 LTS, pnpm, Supabase CLI, Wrangler CLI, Docker (for `supabase start` local stack).

**Client inputs to collect now** (blockers for later phases): branch list + GSTINs, invoice series format sign-off, logo assets (SVG if possible — current file: `logo.png`), service/package price list, staff list with roles, discount caps, commission rules, consent form texts (3 languages), existing patient data files for migration.

---

## 2. Phase 0.5 — Repository & project scaffold

### 2.1 Decisions (fixed)
- **Single Next.js app** (not a monorepo) with route groups: `(admin)` for staff app, `(portal)` for patient portal, `(auth)` for login flows. Shared components/db layer. Split later only if portal needs independent deploys.
- **Next.js 15+ App Router, TypeScript strict, Tailwind CSS v4, shadcn/ui.**
- **Deployment adapter: vinext (DONE — scaffolded 2026-11-16 with `create-vinext-app`).** vinext implements the Next.js 16 API (App Router, RSC, server actions, route handlers, `proxy.ts`) on Vite and runs dev inside `workerd`. Known gaps that affect us: `next/image` has no build-time optimization (fine — patient photos are private signed URLs); `next/font/google` loads fonts at runtime from Google's CDN (no self-hosting); native Node modules like `sharp` can't run. Fallback if a blocker appears: `@opennextjs/cloudflare` (only `vite.config.ts`, `cloudflare.config.ts` and scripts change; app code stays).
- State/data: React Server Components first; TanStack Query only where client interactivity demands it (calendar, wizard). Forms: react-hook-form + zod. No Redux.
- IDs: UUID v7 (`uuid_generate_v7()` via extension or app-side) for all PKs. Human codes (patient code, invoice no) are separate generated columns.

### 2.2 Scaffold steps (as actually run)
```bash
pnpm create vinext-app@latest mayur-scaffold --platform cloudflare --name mayur --data-cache none \
  --cdn-cache none --image-optimization none --no-prerender --no-warm-cache --use-pnpm --skip-install --disable-git --yes
# generated in scratchpad, copied into d:\Freelance\mayur (folder already held docs/logo)
pnpm install
pnpm add @supabase/supabase-js @supabase/ssr zod react-hook-form @hookform/resolvers date-fns @date-fns/tz server-only
# then: every "latest"/"^" version pinned to the exact installed version in package.json,
# and package.json "pnpm.onlyBuiltDependencies": ["workerd","esbuild"] so workerd's install script runs
```
Still to add when the step needs them: `@tanstack/react-query recharts` (M2/M6), shadcn/ui (M1 layout step — verify its CLI works with a Vite/vinext project), `vitest @testing-library/react playwright` (first tests), `supabase` CLI as devDependency (migrations).

Scripts: `pnpm dev` (vite dev in workerd, port 5173) · `pnpm build` · `pnpm start` (preview built Worker) · `pnpm deploy` (vinext-cloudflare deploy) · `pnpm exec cf workers types` before `pnpm exec tsc --noEmit`.

### 2.3 Folder structure (create now, keep stable)
**Changed from the original plan:** vinext uses a **top-level `app/`** (no `src/`), so `components/`, `lib/`, `config/` also sit at the repo root and `@/*` maps to `./*`. Session refresh lives in root **`proxy.ts`** (Next.js 16 name for `middleware.ts`). Read the tree below with `src/` removed.
```
src/
  app/
    (auth)/login, otp, forgot-password
    (admin)/dashboard, appointments, patients, enquiries, treatment-plans,
            photos, billing, pharmacy, catalog, staff, messages, reports, settings
    (portal)/p/...            # patient portal routes
    api/
      webhooks/razorpay/route.ts
      webhooks/messagecentral/route.ts
      webhooks/resend/route.ts
      cron/route.ts           # single cron entry, dispatches jobs (secured by secret header)
  components/
    ui/                       # shadcn
    layout/                   # Sidebar, Topbar, BranchSwitcher, PageShell
    calendar/  booking/  patients/  billing/  photos/  shared/
  lib/
    supabase/ (client.ts server.ts admin.ts middleware.ts)
    auth/ (claims.ts permissions.ts)
    integrations/ (messagecentral.ts razorpay.ts resend.ts)
    pdf/  gst.ts  money.ts  dates.ts  audit.ts  outbox.ts
  db/
    types.ts                  # generated: supabase gen types
  config/
    permissions.ts  statuses.ts  constants.ts
supabase/
  migrations/  seed.sql  config.toml
  functions/                  # edge functions if needed
docs/  (PRD.md, IMPLEMENTATION.md, DESIGN.md, sop/ — moved here 2026-11-21)
```

### 2.4 Environment variables (define in `.env.local`, Wrangler secrets, GitHub secrets)
Full template with comments: `.env.example` (committed). Real values: `.env.local` (git-ignored) for dev, Worker secrets for prod. Supabase now issues **publishable/secret keys** instead of anon/service_role, and signs JWTs with asymmetric keys — the app verifies sessions with `auth.getClaims()` (JWKS), not `getSession()`.
```
NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
SUPABASE_SECRET_KEY                  # server only, bypasses RLS
DATABASE_URL / DIRECT_URL            # migrations/CLI only (pooler URLs, password percent-encoded)
MC_BASE_URL / MC_CUSTOMER_ID / MC_AUTH_TOKEN
RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET / RAZORPAY_WEBHOOK_SECRET
RESEND_API_KEY / RESEND_FROM="MAYUR <no-reply@mail.madhaavclinic.com>"
CRON_SECRET                          # shared secret for /api/cron
APP_URL
R2 binding: MEDIA_BUCKET (wrangler.jsonc)
```

### 2.5 Cloudflare setup steps
1. Install + configure the vinext adapter per its skill; create `wrangler.jsonc` with: name `mayur`, compatibility flags it requires, R2 binding `MEDIA_BUCKET` → bucket `mayur-media` (+ `mayur-media-staging`), cron trigger `*/5 * * * *` → fetch `${APP_URL}/api/cron` with `CRON_SECRET`.
2. Two environments: `staging` (workers.dev or `staging.` subdomain) and `production` (custom domain).
3. Verify in the M1 spike: streaming SSR, server actions, `next/image` (use Cloudflare Images or unoptimized + R2 variants), PDF generation path (§10).

---

## 3. Phase 0.75 — Supabase foundation

### 3.1 Workflow rules
- **All schema via migrations** in `supabase/migrations` (never dashboard edits on prod). **Docker is not installed on the dev machine, so there is no local `supabase start` stack.** Workflow instead: hand-write SQL migration files → apply to the cloud **development** project (Supabase MCP `apply_migration`, or `supabase db push --db-url $DIRECT_URL`) → verify → promote to prod via CI. RLS tests (§12) run against the dev project with throwaway test users. If Docker gets installed later, switch back to the local stack.
- **No ORM.** The Supabase dashboard suggests Prisma, but Prisma connects as the `postgres` superuser and **bypasses RLS**, which is our main security layer (§3.3). All app data access goes through the Supabase clients in `lib/supabase/`.
- After every migration: `supabase gen types typescript --local > src/db/types.ts`.
- Seed: `supabase/seed.sql` creates demo business, 2 branches, roles, sample services/packages/products, test users.

### 3.2 Auth model (critical — read carefully when resuming)
- **Staff:** Supabase Auth users (email+password). Phone-OTP login for staff goes through our own flow (§3.3) then `signInWithPassword`-equivalent via admin-generated one-time link, or simply keep staff on email+password + optional TOTP. **Decision: staff = email+password (+ TOTP for admins); patients = phone OTP.**
- **Patients:** Supabase Auth users created with `phone` as identity but OTP delivery is **ours** (Message Central), not Supabase's SMS. Flow: `/api/auth/otp/send` → MC sends OTP → `/api/auth/otp/verify` → on success, server (service role) calls `auth.admin` to create/find user by phone and `generateLink`/`createSession` → set Supabase session cookies via `@supabase/ssr`.
- **Custom claims:** Postgres function + **Auth Hook (Custom Access Token)** adds to JWT: `app_role`, `business_id`, `branch_ids` (array), `staff_id` / `patient_id`. Claims refresh on token refresh; after role/branch changes, force re-login or wait ≤1h expiry.
- `src/lib/auth/permissions.ts` holds the **permission matrix** (module × action × role) mirrored from PRD §4; a `can(user, action, resource)` helper used in every server action; RLS is the backstop.

### 3.3 RLS strategy (pattern — apply to every tenant table)
- Every tenant table has `business_id uuid not null` and (where branch-scoped) `branch_id uuid not null`.
- Helper SQL functions: `auth_business_id()`, `auth_branch_ids()`, `auth_role()`, `auth_staff_id()`, `auth_patient_id()` reading JWT claims.
- Standard policies:
  - SELECT: `business_id = auth_business_id() AND (branch_id = ANY(auth_branch_ids()) OR auth_role() IN ('super_admin','accountant'))`
  - INSERT/UPDATE/DELETE: same + role check via a `role_permissions` lookup table, e.g. `has_perm('invoices','create')`.
  - Patient-facing tables add: `OR patient_id = auth_patient_id()` on SELECT for their own rows.
- Service-role client (`admin.ts`) bypasses RLS — use **only** in webhooks, cron, auth flows; never in request handlers acting for a user.
- Append-only tables (`audit_logs`, `stock_ledger`, `wallet_transactions`, `appointment_status_history`): INSERT-only policies; no UPDATE/DELETE for anyone but service role.

### 3.4 Storage
- Buckets: `photos` (private), `documents` (private), `branding` (public: logos, watermark). Patient photos path: `photos/{business_id}/{patient_id}/{photo_id}.jpg`. Access via short-lived signed URLs generated server-side. Large/long-term originals can later move to R2 — keep a `storage_provider` column on `photos`.

---

## 4. Database schema — migration order & key table shapes

Create migrations in this exact order (dependencies flow downward). Shapes below list the non-obvious columns; all tables also get `id uuid pk`, `business_id`, `created_at`, `updated_at`, `created_by`.

**Migration 001 — extensions & helpers:** uuid v7, `citext`, helper claim functions, `has_perm()`, `audit_log()` trigger function, `updated_at` trigger.

**002 — org:** `businesses(name, legal_name, logo_url)`; `branches(code, name, address, gstin, timezone default 'Asia/Kolkata', phone, invoice_prefix, active)`; `rooms(branch_id, name, space_type, active)`; `equipment(branch_id, name, type)`; `working_hours(branch_id, weekday, open_time, close_time, closed bool)`; `holidays(branch_id, date, label)`.

**003 — people:** `roles(key, label)` seeded: super_admin, branch_manager, doctor, therapist, front_desk, counsellor, pharmacist, accountant; `role_permissions(role_key, module, action)`; `staff_profiles(user_id fk auth.users, role_key, home_branch_id, name, phone, email, specialization, reg_no, photo_url, active)`; `staff_branches(staff_id, branch_id)`; `staff_off_days(staff_id, date/weekday, reason)`.

**004 — patients:** `patients(code generated e.g. 'MAY-'||branch_code||'-'||seq, name, phone citext unique per business, email, gender, dob, profession, address jsonb, source, referred_by, assigned_doctor_id, tags text[], active, portal_user_id fk auth.users null)`; `patient_family(patient_id, relative_patient_id, relation)`; sequences per branch for codes.

**005 — catalog:** `service_categories`; `services(name, category_id, sac_code, duration_min, gst_pct, requires_staff_type, active)`; `service_branch_prices(service_id, branch_id, price)`; `service_rooms(service_id, room_id)`; `body_parts(parent_id, name, code)` seeded hierarchy; `packages(name, code unique, category_id, total_sessions, validity_days, gst_pct, active)`; `package_branch_prices`; `package_rooms`; `package_session_templates(package_id, seq, name, gap_days, service_ids uuid[])`; `discount_caps(scope: service/package/category/global, ref_id, max_pct)`.

**006 — appointments:** enum `appt_status('draft','tentative','scheduled','confirmed','checked_in','engaged','completed','no_show','cancelled','deleted','past_dated')`; enum `appt_type('consultation','counselling','procedure','follow_up')`; `appointments(branch_id, patient_id, type, status, starts_at timestamptz, ends_at, notes, package_instance_session_id null, booked_by, cancellation_reason, source('staff','portal'))`; `appointment_resources(appointment_id, resource_type('doctor','therapist','room','equipment'), resource_id)` — conflict checks via exclusion constraint on (resource, tstzrange) where overlap not allowed; `appointment_status_history(appointment_id, from, to, at, by)`.

**007 — packages sold:** `package_instances(package_id, patient_id, branch_id, price, discount, gst_pct, status('active','paused','completed','discontinued'), valid_till, payment_terms)`; `package_instance_sessions(instance_id, seq, name, planned_date, appointment_id, status('pending','scheduled','completed','missed','swapped'), services jsonb)`; `session_body_areas(session_id, body_part_id, completed_at, by)`; `session_signoffs(session_id, code, verified_at)`; `package_adjustments(instance_id, kind('swap','extend','pause'), detail jsonb)` — audited.

**008 — clinical:** `consultation_templates(specialty, name, schema jsonb)`; `consultations(appointment_id, patient_id, doctor_id, template_id, data jsonb, diagnosis text[], advice)`; `rx_templates(doctor_id null=shared, name, items jsonb)`; `prescriptions(consultation_id, patient_id, doctor_id, items jsonb[{drug, strength, dose, freq, duration, instructions, product_id?}], notes, pdf_url)`; `treatment_plans(patient_id, doctor_id, status, total_cost)`; `treatment_plan_items(plan_id, service_id, params jsonb, body_part_ids uuid[], cost)`; `surgery_templates(name, steps jsonb)`; `documents(patient_id, kind('lab_report','other'), file_url, label, patient_visible bool default true)`. **Patient self-view flags:** `photos` and `clinical_notes` get `patient_visible bool default false`; invoices, payments, prescriptions, package progress, appointments and documents are patient-visible by default — portal RLS SELECT policies include `patient_id = auth_patient_id()` and respect `patient_visible` where present.

**009 — photos & consent:** `consent_documents(type('photo','treatment','surgery'), lang, body, version, status('draft','published','archived'))`; `consent_acceptances(patient_id, consent_document_id, method('signature','otp','portal'), signature_url, accepted_at, captured_by)`; `photos(patient_id, appointment_id?, service_id?, session_id?, body_part_id?, angle, kind('before','after','during'), usage_tags text[], file_path, thumb_path, taken_at)` — **DB trigger/application check: insert requires current published photo-consent acceptance**; `photo_annotations(photo_id, layers jsonb)`; `photo_exports(photo_ids, watermarked bool, anonymized bool, by, purpose)`.

**010 — billing:** enum `invoice_type('tax','retainer','credit_note')`; `invoice_series(branch_id, fy, next_no)`; `invoices(branch_id, patient_id, type, number unique, date, revenue_source, salesperson_id, status('unpaid','partial','paid','void'), subtotal, discount_total, taxable_value, cgst, sgst, igst, total, balance, package_instance_id?, notes, pdf_url)`; `invoice_items(invoice_id, kind('service','package','product','consultation'), ref_id, description, qty, rate, discount, gst_pct, gst_mode('incl','excl'), taxable bool, line_total)`; `payments(invoice_id?, patient_id, amount, received_at, by)`; `payment_splits(payment_id, method('cash','card','upi','bank','wallet','razorpay','other'), amount, txn_ref, remarks)`; `credit_notes(invoice_id, amount, reason, applied_to)`; `wallets(patient_id unique, balance)`; `wallet_transactions(wallet_id, kind('topup','payment','refund','adjustment','import'), amount signed, method, ref, remarks)` — balance maintained by trigger, append-only; `razorpay_events(event_id unique, payload, processed_at)` (idempotency); `payment_links(patient_id, invoice_id?, rzp_link_id, amount, status)`; `day_closures(branch_id, date, totals jsonb, closed_by, closed_at)` — edits to closed-day payments require super_admin + audit.
- **GST engine note:** package dynamic billing = invoice issued per receipt against package (receipt-basis), with `package_revenue_recognition` view summing recognized vs pending. Confirm final mechanics with client's CA before M3 exit (PRD risk).

**011 — inventory:** `vendors(name, gstin, phone, email, address)`; `products(name, sku, barcode, category_id, kind('rx','otc'), purpose('resale','internal','both'), unit, pack_size, hsn, gst_pct, mrp, selling_price, batch_tracked bool, active)`; `product_branch_stock(product_id, branch_id, reorder_level)`; `product_batches(product_id, branch_id, batch_no, expiry, qty_on_hand, cost)`; `stock_ledger(branch_id, product_id, batch_id?, movement('purchase','sale','consumption','transfer_out','transfer_in','writeoff','adjustment','internal_issue'), qty signed, ref_table, ref_id, by)` append-only — `qty_on_hand` maintained by trigger from ledger; `purchase_orders(branch_id, vendor_id, status('draft','sent','partial','closed','cancelled'))` + `po_items`; `grns(po_id?, branch_id, vendor_id)` + `grn_items(product_id, batch_no, expiry, qty, cost)`; `transfers(from_branch, to_branch, status('requested','dispatched','received'))` + `transfer_items` (in-transit = dispatched−received); `consumption_recipes(name, service_id?)` + `recipe_items(product_id, default_qty, unit)`; `consumptions(session_id/appointment_id, staff_id)` + `consumption_items(product_id, batch_id, qty)`; `internal_orders(branch_id, issued_to_staff_id)` + items; `write_offs(reason)` + items.

**012 — enquiries/AIQ:** `enquiries(patient_id?, name, phone, source, interest, status('new','contacted','consulted','quoted','negotiation','won','lost'), lost_reason, counsellor_id, next_follow_up)`; `quotations(enquiry_id?, patient_id, title, items jsonb, total, valid_till, status, version)`; `follow_ups(ref_table, ref_id, due_at, done_at, notes, assigned_to)`; `tasks(title, assigned_to, due_at, status, ref)`; `observations(enquiry_id, text, by)`.

**013 — commissions:** `commission_profiles(name, type('pct','fixed'), value, base('gross','net','profit'), source('service_sale','package_sale','product_sale','service_perf','package_perf'), effective_from, effective_to, status('draft','active','inactive','archived'))`; `commission_profile_scopes(profile_id, scope('service','branch','staff'), ref_id)`; `commission_tiers(profile_id, threshold, value)`; `commission_entries(profile_id, staff_id, source_ref, base_amount, amount, period)` generated by trigger/cron on qualifying events; `payouts(staff_id, period, amount, paid_at, by)`; `staff_targets(staff_id, period, target_amount)`.

**014 — messaging:** `message_templates(key, channel('email'), lang, mc_template_name, subject, body, variables text[], approved bool)`; `message_events_config(event_key, enabled, channels text[], offset_minutes, branch_id?)`; `messages_outbox(channel, to_addr, template_key, variables jsonb, patient_id?, ref, scheduled_at, status('queued','sending','sent','delivered','read','failed'), provider_msg_id, error, attempts)` — cron drains queue; webhook updates delivery status; `campaigns` (P1).

**015 — portal/shop:** `shop_products(product_id fk, visible, images, description)`; `carts/cart_items`; `shop_orders(patient_id, status('placed','paid','ready','collected','cancelled'), total, rzp_order_id)` + items; `promos(code, kind, value, valid, usage_limit)`; `favorites(patient_id, kind('doctor','product','service'), ref_id)`; `feedback(patient_id, ref('consultation','treatment','visit'), ref_id, rating, comments, flagged)`; `notifications(user_id, title, body, read_at, link)`.

**016 — ops:** `audit_logs(actor_id, actor_role, action, table_name, row_id, before jsonb, after jsonb, at, branch_id)` — generic trigger attached to sensitive tables (payments, invoices, discounts, clinical, deletions, settings); `settings(key, branch_id?, value jsonb)`; `data_requests(patient_id, kind('export','erasure'), status)`.

**Indexes to create with the tables:** `(branch_id, starts_at)` on appointments; `(patient_id, created_at)` on invoices/payments/photos; `(status, scheduled_at)` on outbox; GIN on tags/text-search columns; trigram index on `patients.name` + `patients.phone` for global search.

---

## 5. Cross-cutting conventions (apply from the first line of code)

1. **Data access:** all mutations via **server actions** in `src/app/**/actions.ts` (or module-level `src/lib/actions/*`), each: zod-validate input → `can()` permission check → business logic → audit where sensitive → return typed result `{ok} | {error}`. Reads: RSC with the SSR supabase client. No direct supabase calls from client components except Realtime subscriptions.
2. **Money:** integers in paise everywhere in DB (`bigint`), format at the edge via `lib/money.ts`. GST math in `lib/gst.ts` — single tested module: inclusive/exclusive, CGST/SGST vs IGST (compare branch GSTIN state code vs place of supply; intra-state default), rounding per-line half-up to paise, invoice-level rounding row.
3. **Time:** store `timestamptz` UTC; branch timezone from `branches.timezone` for all display/slot math (`date-fns-tz`). Never use server-local time.
4. **Status enums** live in `config/statuses.ts` with color + label — single source for legend chips, calendar cards, badges.
5. **Outbox pattern:** anything external (email, Razorpay link creation on auto-flows) is a row in `messages_outbox`/job table; `/api/cron` drains with retry/backoff; handlers idempotent via provider ids.
6. **Audit:** `lib/audit.ts` helper + DB triggers; never bypass.
7. **Errors:** typed error codes; user-visible toasts with plain language; server logs without PII.
8. **Testing baseline:** `lib/gst.ts`, slot-conflict logic, package auto-scheduling, commission calc, wallet trigger — each gets unit tests *when written*, not later. Playwright smoke per milestone exit.

---

## 6. Design system implementation (before M2 UI)

**Authoritative spec: `DESIGN.md` v2** (blended peacock-logo × madhaav-web palette; Cliniceo chassis). Implement from it, not from this summary:

1. Tailwind v4 `@theme` tokens: paste the block from DESIGN.md §2.2 into `globals.css` — primary peacock `#1D63AC` (hover `#164E8C`), accent ember `#F26A21` (interactive accent only: focus rings, active nav), info teal `#0E7490`, destructive crimson `#A61E22`, gold `#D4B106` micro-accents, cocoa/clay text, shell canvas, cream sunken surfaces, sand borders, sidebar teal-night `#0F4C52`. Components use **semantic names only** (`bg-primary`, `bg-surface`, `text-text-muted`).
   - Status colors per DESIGN.md §4 (engaged = teal `#0D9488`; ember, peacock button-blue, and gold are never status colors). Type tints: consultation `#FEF9C3`, counselling `#CFFAFE`, procedure `#FCE7F3`, follow-up `#F3E8FF`. `config/statuses.ts` imports from these tokens.
2. Fonts via `next/font`: DM Sans (UI, tabular-nums for money) + Playfair Display (page titles, KPI numerals, portal, PDFs); include the `Rupee` U+20B9 @font-face trick from madhaav-web.
3. Build layout shell first: `Sidebar` (teal-night `#0F4C52`, icon+label, collapsible, ember active indicator per DESIGN.md §6), `Topbar` (global patient search w/ cmd-k, BusinessSwitcher, BranchSwitcher writing to a cookie+context consumed by all queries, bell, user menu), `PageShell` (title, actions slot, filter bar slot).
4. Shared primitives: `StatusBadge`, `KpiCard` (tinted variants per TrueAtoms), `DataTable` (server pagination, sort, saved filters, CSV export button), `EmptyState`, `Stepper` (vertical, Done/Current badges), `MoneyInput`, `PhoneInput`, `DateRangeChips` (7d/month/90d/365d/custom), `ConfirmDialog`.
5. Calendar: FullCalendar premium is paid for resource-timeline — **decision: use FullCalendar `resourceTimelineDay` under its license terms if client buys license, else build custom resource grid** (rows = resources, CSS grid columns = 15-min slots, absolutely-positioned cards). Evaluate in M2 spike; record outcome in §16. Day/week/month patient-grid uses FullCalendar free timeGrid/dayGrid.

---

## 7. Milestone build plans (M1–M8)

Each milestone lists: build order, key routes, acceptance checks. Module behavior specs are in PRD §6 — do not re-invent; open the PRD section alongside.

### M1 — Foundation (PRD §6.1, §6.2, §6.3 partial, §6.16 partial)
Order:
1. Scaffold (§2), Cloudflare deploy pipeline (§2.5) with hello-world → **spike checks:** server actions on Workers, R2 signed upload, PDF approach (§10), Supabase SSR auth round-trip. Record results §16.
2. Migrations 001–005, 016. Seed data. Type generation.
3. Auth: staff email+password login, session middleware, custom-claims hook, permission matrix + `can()`, protected route groups, login page, TOTP for admins (P1 if time).
4. Patient OTP auth flow (MC Verify integration `lib/integrations/messagecentral.ts`: `sendOtp(phone)`, `verifyOtp(phone, code, verificationId)`; rate-limit 3/10min per phone via a `otp_attempts` table).
5. Settings screens: businesses, branches (hours, holidays, rooms, equipment, invoice prefix), staff CRUD + role/branch assignment, roles/permissions viewer.
6. Patient module: list (search by name/phone/code — trigram), create/edit, profile shell with tabs (empty tabs stubbed), CSV import wizard (upload → map columns → validate preview → commit), export. **On registration (reception):** generate unique patient code, show/print the patient number + portal link for reception to hand over (no welcome SMS — OTP-only SMS policy); phone-number edits are permission-gated (`patients.change_phone`, audited) since phone = portal identity.
7. Audit log viewer (admin).
Routes: `/login`, `/dashboard` (stub), `/settings/*`, `/patients`, `/patients/[id]`.
**Exit checks:** two seeded branches; staff of branch A cannot read or edit branch B rooms/hours/prices or create staff there, and cannot change a patient's phone without `patients.change_phone` (RLS + trigger verified by test); patients are visible across branches of the same business but never across businesses; patient import of 1k rows < 30s; audit rows on patient edit; deployed to staging URL.

### M2 — Scheduling (PRD §6.4)
Order:
1. Migrations 006 (+ exclusion constraints), slot engine `lib/slots.ts`: inputs branch hours, holidays, resource off-days, existing bookings, service duration, overlap rules → outputs free slots; OFF/FULL day markers. Unit-test heavily.
2. Booking wizard (7 steps per PRD §6.4) at `/appointments/new` — stepper + sticky summary; patient inline-create; draft save; manual slot entry (permission `appointments.manual_slot`).
3. Calendars at `/appointments`: resource view + day/week/month + list view; status legend filter chips; click card → detail drawer (status actions, reschedule, cancel w/ reason, payments shortcut); drag-drop reschedule (resource view) with conflict re-check; Realtime subscription to refresh.
4. Check-in flow: status transitions enforced by map in `config/statuses.ts`; outstanding-dues banner on check-in (reads balance).
5. Reminder engine v1: migrations 014; template manager screen; event config screen; outbox + cron drain; Resend email + in-app (no SMS, no WhatsApp); delivery webhook → status update; message history screen `/messages`; manual send from patient profile.
6. No-show cron (grace period from settings), past-dated approval queue.
**Exit checks:** double-booking a room rejected; overlapping allowed where configured; T-24h reminder actually delivered on staging to test number; legend filters < 300ms; no-show auto-marks.

### M3 — Billing (PRD §6.10)
Order:
1. Migrations 010. `lib/gst.ts` + full unit-test pack (inclusive, exclusive, taxable/non-taxable mix, discounts, rounding — build the **CA-reviewed invoice test pack** here).
2. Invoice create flow (standalone + from booking wizard step 6 + from appointment drawer): header (patient, branch, revenue source, salesperson), line items of all kinds, discount w/ cap check + override approval, GST modes.
3. Payments: multi-split capture UI, part-payments on existing invoices, balance tracking, receipts PDF.
4. Wallet: create/top-up/pay/refund-to-wallet, ledger view, import/export.
5. Razorpay: `lib/integrations/razorpay.ts` (create order, create payment link, verify webhook signature, refunds); webhook route with `razorpay_events` idempotency; payment links copied by staff or paid from the patient portal (no WhatsApp).
6. Credit notes; retainer invoices; invoice numbering per series/FY (gapless via `invoice_series` row-lock).
7. Invoice PDF (§10) with letterhead + UPI QR; print / download / email only — never SMS or WhatsApp.
8. Daily payment dashboard, day-end report + day close lock; accountant role views + GST rate-wise export; Excel/CSV exports.
**Exit checks:** test-pack invoices match CA-approved numbers to the paisa; webhook replay does not double-credit; day-close blocks edits for non-admin; accountant sees billing but not clinical tabs.

### M4 — Packages & Clinical (PRD §6.5, §6.7, §6.8)
Order:
1. Migrations 007–009. Catalog screens: services, categories, body parts, packages (session-plan editor with gap days), discount caps.
2. Sell package → `package_instances` (from booking wizard, patient profile, or quotation later); auto-schedule sessions by gap days; reschedule-one-shifts-rest logic (completed untouched) — unit-test; pause/extend/swap-service adjustment flows (audited); package progress UI on patient profile.
3. Session completion flow: body-area checklist → sign-off OTP (optional per settings) → consumption screen (stub until M5 wires stock) → post-care message trigger.
4. Consultations: template builder (jsonb schema → rendered form), consultation screen from appointment, diagnosis/advice, print.
5. Rx: drug list (from products + free text), rx_templates CRUD, apply-template, Rx PDF with letterhead/signature (print / portal).
6. Treatment plan builder (Cliniceo layout per PRD §7.2.4): stepper + params + body-part chips + cost summary; convert plan → quotation/package.
7. Photos: upload (client-resize + thumb), consent gate (block w/ CTA to capture consent: signature pad or OTP), library grid + filters, before/after compare slider, watermark + identity-blur export (canvas-based), annotation tool (react-konva: pen/arrow/text layers saved as jsonb).
8. Consent manager: versions, publish/archive, multilingual, acceptance capture + display on patient record.
**Exit checks:** moving session 2 of 6 shifts 3–6 by gap days, session 1 (completed) untouched; photo upload blocked without current consent version acceptance; anonymized export has no identity region; Rx printable in < 5 clicks from appointment.

### M5 — Inventory & Pharmacy (PRD §6.9)
Order: migrations 011 → product/vendor CRUD + import → opening stock entry (ledger 'adjustment') → POs → GRN (creates batches) → stock overview (per-branch, batch drill-down, valuation) → low-stock & expiry alerts (dashboard widget + daily digest via outbox) → transfers (request/dispatch/receive, in-transit view) → pharmacy POS (sell products, fulfil prescription from Rx list, FEFO batch suggestion, invoice via M3 engine) → internal orders → consumption recipes + wire session-completion consumption to deduct ledger → write-offs + stock take.
**Exit checks:** ledger sum == qty_on_hand always (constraint test); FEFO suggests earliest expiry; selling more than batch qty blocked; transfer shows in-transit until received; Rx fulfilment decrements and links back to prescription.

### M-SOP — SOP compliance (PRD §6.17; client SOP manuals v1.0 in `sop/`)
Source: six SOP manuals (Receptionist, Doctor, Technician, Accountant, Admin/HR, Center Head). Build order — each phase ships with RLS persona tests and gates enforced in the database (not only in the UI):
- **S1 — Roles, permissions, mandatory fields, journey gates (first).** Roles relabelled to SOP designations, new `hr_admin`; permission matrix per §6.17 (accountant: billing + inventory/purchase; technician: treatment recording; consent capture by kind — clinical consents only by doctor/therapist/technician). Patient medical-history declaration (conditions, allergies, medications, each listed or "None"; pregnancy for female patients) required at registration; consultation SOP checklist (9 steps) required to save; treatment record SOP 4.4 fields required to complete a session / procedure task; consent-before-treatment gate; preparation & infection-control confirmations on the treatment record; digital payments need a transaction reference; follow-up date or reason after every treatment (creates a front-office follow-up task); centrally approved protocol / aftercare / preparation text per service (Super Admin only).
- **S2 — Daily operations.** Opening/closing checklists (configurable items + responsible role, SOP defaults seeded, Center Head sign-off, closing checklist required before day close); equipment register: daily equipment checklist (7 items), usage log, malfunction → out of service (blocks booking), maintenance & calibration schedule with due alerts; sterilisation register (pack/cycle no., expiry, checked before use); biomedical-waste register; branch emergency contacts + protocol; stock requirement (indent) → PO approval; seeded inventory categories + product storage instructions; waiting-time timer and delay flag; "report an issue" (damage / malfunction / shortage / concern) to the Center Head.
- **S3 — Quality.** Incident reports incl. data breach and referral (doctor notified), complaint register (SOP 8-step workflow, clinical complaints to a doctor), patient feedback form, internal audits with corrective actions (observation → owner → action → target date → verify → close) on the SOP audit schedule.
- **S4 — HR (Admin/HR SOP).** Attendance check-in/out with the 10-minute / 5-minute-grace rule and late marks, leave requests + approval (Fri–Sun only as approved emergency), shift-change requests, training register + equipment operator authorisation, SOP library with per-version acknowledgement (name, designation, branch, date, on-screen signature, reporting manager; required before first use) and annual review reminder, reporting manager per employee, reception coverage + two lunch batches, shift handover note, suggestion box, conduct / repeated-violation log, repeated-late alert, joining/exit checklists, monthly attendance & manpower report, attendance export for salary.
- **S5 — Finance & MIS.** "Every service billed" check, daily financial closure checklist (cash counted vs system, UPI/card, invoices, discounts/refunds, package sales/utilisation, pending, cash handover, discrepancy), cash reconciliation report, Daily Branch Performance Report (8 SOP metrics) sent to Central Management at day close, Monthly MIS, Monthly Branch Audit Checklist.
- Inventory SOP items (purchase approval before ordering, receipt verification checks, expired stock not sellable, weekly inventory review) are built into the M5 screens.
**Exit checks:** a patient can't be registered without the medical-history declaration; a consultation can't be saved without the SOP steps; a session can't be completed without the SOP 4.4 fields or with missing consent; a faulty machine can't be booked; the day can't be closed with an incomplete closing checklist or financial closure; a staff member who hasn't acknowledged the current SOP version is asked to before working.

### M6 — Growth layer (PRD §6.6, §6.11, §6.13, §6.14)
Order: migrations 012–013 → enquiry pipeline (kanban + list, sources, statuses, lost reasons) → doctor→counsellor forwarding from consultation → quotation builder (versioned, PDF print/email, convert→package+booking) → follow-ups & tasks dashboards → feedback forms + post-visit trigger + Google-review prompt on high score + low-score manager alert → commissions (profiles, tiers, scopes, entry generation on invoice-paid/session-completed events, accrual ledger, payouts, target-vs-achievement) → report library: implement each report in PRD §6.14 as a parameterized query + DataTable + CSV export; dashboards per role with KPI cards + charts.
**Exit checks:** quotation→package carries price & sessions correctly; commission entries match hand-computed fixtures (pct/fixed/tiered × gross/net); every PRD §6.14 report renders & exports; cross-branch comparison for super admin only.

### M7 — Patient portal & shop (PRD §6.15)
Order: migrations 015 → portal shell (mobile-first, bottom nav) → OTP login (registered phone + OTP; patient code accepted as alternate lookup; **first login links `patients.portal_user_id` by matching the registered phone — no self-signup creates a new patient record**) → **My Record section (P0, build first):** invoices + payment status + outstanding + PDFs, payment/wallet ledger, procedures & sessions done with package progress, prescriptions, lab reports/documents, signed consents — all read-only via portal RLS, honoring `patient_visible` flags → profile + family → doctor directory & schedules → booking flow (branch→service→provider→slot→advance pay via Razorpay checkout) → my appointments (reschedule/cancel within policy windows from settings; package-aware reschedule) → my treatments (package progress, post-care, Rx PDFs, invoices, wallet) → tokenized self-reschedule links from reminders → shop: catalog, product detail, favorites, cart, promo codes, Razorpay checkout, order statuses (pickup), order history → notifications center → feedback prompts → PWA manifest + service worker + install prompt.
**Exit checks:** portal booking lands on staff calendar instantly (Realtime); patient sees only own data (RLS test); payment success via webhook flips order+invoice state; Lighthouse PWA pass; works on low-end Android Chrome.

### M8 — Hardening & rollout
1. Load test: 200 concurrent staff on calendar + booking (k6); fix hot paths/indexes.
2. Security pass: OTP rate limits, webhook signatures, signed-URL expiry, RLS audit script enumerating tables without policies, dependency audit, pen-test checklist.
3. Data migration: client files → staging import → validation report → client sign-off → prod import.
4. DPDP: data-export bundle (patient summary PDF + JSON), erasure workflow honoring GST retention.
5. Training: role-based walkthrough docs/videos; in-app help links.
6. Go-live: branch 1 pilot 2 weeks → fixes → remaining branches. Canary monitoring + Sentry (or Workers analytics) alerts.

---

## 8. Integration implementation details

### 8.1 Message Central (`lib/integrations/messagecentral.ts`)
- Auth: token generation endpoint with `customerId` + key (cache token until expiry). **Confirm exact endpoints/payloads against current MC docs at build time** — do not code from memory.
- Functions: `sendOtp(phone)`, `verifyOtp(verificationId, code)` — OTP only; no SMS notifications, no WhatsApp.
- Delivery-status webhook → `/api/webhooks/messagecentral` → update `messages_outbox.status` by `provider_msg_id`. If MC lacks callbacks for some channel, poll status in cron.
- All sends go through outbox (§5.5). Template names/langs mapped in `message_templates`.

### 8.2 Razorpay (`lib/integrations/razorpay.ts`)
- `createOrder(amountPaise, receipt, notes)` for portal checkout (Checkout.js on client with key_id).
- `createPaymentLink(amountPaise, patient, description, reference_id)` for dues/advances → staff copy the URL; patients can also pay from the portal.
- Webhook `/api/webhooks/razorpay`: verify `X-Razorpay-Signature` (HMAC-SHA256 with webhook secret) → upsert `razorpay_events` (skip if exists) → handle `payment.captured`, `payment_link.paid`, `refund.processed` → create `payments` + splits(method 'razorpay'), update invoice/order/wallet.
- Refunds: server action (permission-gated) → `payments.refund` API → record on refund webhook, not optimistically.

### 8.3 Resend (`lib/integrations/resend.ts`)
- React Email templates in `src/emails/`: otp (fallback), booking confirmation, invoice (PDF attached or link), receipt, reminder, feedback, day-end digest, insights digest.
- Status webhook `/api/webhooks/resend` → outbox status updates.

---

## 9. Cron jobs (single `/api/cron` dispatcher, 5-min tick; job table or switch on minute)
- drain `messages_outbox` (batch 50, retries w/ backoff, max 5 attempts)
- enqueue appointment reminders (T-24h, T-2h windows)
- mark no-shows past grace period
- package sessions due / validity expiring notices
- payment-due reminders (configurable cadence)
- low-stock + expiry digest (daily 08:00 IST)
- birthday/anniversary greetings (daily)
- commission entry sweep (hourly safety net; primary is event-driven)
- day-end digest to owners (daily 21:30 IST)
- feedback requests post-visit (hourly)
Guard: `Authorization: Bearer CRON_SECRET`; every job idempotent; log runs to `cron_runs` table.

---

## 10. PDF generation
Needed for: invoices, receipts, Rx, quotations, patient summary, reports.
**Approach (validate in M1 spike):** Option A — `@react-pdf/renderer` in a Worker route (check Workers compatibility/bundle size). Option B — HTML template + Cloudflare **Browser Rendering API** (puppeteer binding) → PDF. Option C — small external render service (Railway/Fly) called server-side.
Preference: B (pixel-perfect letterheads, one template system with web views). Record chosen option in §16. Store PDFs in `documents` bucket with signed URLs; regenerate-on-demand rather than hard-depending on stored file.

---

## 11. Global search (topbar)
`/api/search?q=` → patients (name trigram, phone prefix, code exact), invoices (number), enquiries. Debounced cmd-k palette. Branch-scoped by claims.

---

## 12. Testing & quality gates
- **Unit (vitest):** gst.ts, slots.ts, package scheduling/reschedule, wallet trigger math (via pgTAP or SQL tests), commission calc, FEFO picker.
- **RLS tests:** script with 3 personas (branch-A staff, branch-B staff, patient) asserting cross-access denials on every tenant table — run in CI against local supabase.
- **E2E (playwright) per milestone exit:** login → book → check-in → complete → invoice → pay → report shows numbers.
- **GST invoice test pack:** 12 scenarios spreadsheet signed by CA; fixture-tested.
- CI (GitHub Actions): lint, typecheck, unit, RLS tests → deploy staging on `main`; manual approval → prod (migrations via `supabase db push` with `--linked` prod ref, then `wrangler deploy`). Migrations always deploy **before** app code.

---

## 13. Seed & demo data
`seed.sql`: 1 business (Madhaav), 2 branches (with GSTIN placeholders, Asia/Kolkata, hours Mon–Sat 10:00–20:00), 3 rooms + 1 laser each, 8 staff across roles (password `Demo@1234` on staging only), 20 services, 5 packages (incl. 6-session laser, gap 28), 30 products (10 batch-tracked), 50 patients, 2 weeks of appointments across statuses, sample invoices/payments/wallets, 2 consent versions published (en/hi), message templates seeded.

---

## 14. Branch rollout & migration runbook (M8)
1. Freeze legacy data entry date with client.
2. Import order: patients → wallets/outstanding balances (as opening wallet/invoice entries) → active packages (instances w/ completed-session counts) → upcoming appointments → product stock (opening adjustments w/ batches).
3. Validation report emailed to client: counts, totals vs source, duplicates flagged.
4. Pilot branch live; daily check-in call for week 1; collect issues in repo.
5. Remaining branches weekly.

---

## 15. Performance & scalability guardrails
- p95 targets from PRD §10; measure via Workers analytics + Web Vitals.
- Calendar queries: fetch by (branch, visible date range) only; Realtime channel per branch-day.
- Lists: server pagination everywhere, max 50/page; CSV exports stream via cursor loops (cap 50k rows, else background job + email link).
- Images: client-side resize before upload (max 2048px), thumbs 400px; lazy grids.
- Documented partition plan (appointments, messages_outbox, stock_ledger by month) — implement only past ~5M rows.

---

## 16. Decisions & Discoveries log (append entries here as they happen)
| Date | Decision / discovery | Detail |
|---|---|---|
| 2025-11-16 | Stack fixed by client | Next.js + Cloudflare + Supabase + Message Central + Razorpay + Resend |
| 2025-11-16 | Single app, route groups | Not a monorepo (§2.1) |
| 2025-11-16 | Staff auth = email+password; patients = MC phone OTP | §3.2 |
| 2025-11-16 | Money in paise bigint; GST in lib/gst.ts only | §5.2 |
| 2025-11-16 | Brand = madhaav-web palette, not peacock logo colors | DESIGN.md v1; engaged status changed orange→teal to free orange for brand; DM Sans + Playfair replace Inter |
| 2025-11-16 | **DESIGN.md v2: blended palette** (client request) | Peacock logo colors for structure/actions (primary `#1D63AC`, sidebar teal-night `#0F4C52`, peacock gradient for brand moments, gold micro-accents) + website colors for foundation/accents (shell/cream/sand/cocoa canvas, ember focus/active accent, crimson destructive). Rules: ember/peacock-blue/gold never statuses; one gradient per screen |
| 2025-11-16 | **All service accounts are owned by the client's Gmail** (user instruction) | Never create MAYUR resources under the developer's personal accounts. Developer gets access via invites/OAuth only |
| 2025-11-16 | Supabase project created by client | project_ref `xfbgktmvozvfysdnydka`; MCP registered in project `.mcp.json` (HTTP, OAuth). Region + whether this is staging or prod still to confirm; second project needed for the other env |
| 2025-11-16 | Cloudflare MCP currently authed as developer account (`kuthari.dev@gmail.com`) | Must NOT be used for MAYUR. Waiting for client to invite this login to the client's Cloudflare account, then target it by `account_id` |
| 2026-11-17 | **M1 migrations applied** to `fhvizzdeyxtbstxqhted` (PG 17.12) | 001, 002, 003, 004, 005, 016 recorded in `supabase_migrations`. First attempt at 003 failed: `branch_id = any ((select app.accessible_branch_ids()))` is a uuid-vs-uuid[] type error (parser can't catch it) → helper now `returns setof uuid`, policies use `branch_id in (select app.accessible_branch_ids())`. Persona RLS test (manager, front desk, other business, super admin, portal patient, anon): 21/21 pass, run inside a transaction that raises at the end so nothing persists |
| 2026-11-17 | **Clinic data imported from the Madhaav website source** (user instruction) | Source: `d:\Freelance\madhav\madhaav-web/src/lib/site.ts` + `src/data/*`. 3 clinics, not 1: BAM Berhampur (Odisha), **TNA** Thane West (Maharashtra, HFR IN2710050569), **BHW** Bhiwadi (Rajasthan) — codes TNA/BHW chosen by us, changeable until the first patient is registered there. Hours Mon–Sun 10:00–13:00 & 16:00–20:00 → new `working_hour_breaks` table (019). Services get the site's per-session time as duration; GST 18% cosmetic / 0% medical — to be confirmed by CA. Website cost figures are "typical Indian market ranges", so no prices were imported; kept as notes in service descriptions. Packages built from the site's course/interval stats are inactive drafts. Booking rules from the site stored as settings (30-min slots, capacity 2, 21 days ahead, 60-min notice, free consultation Wednesday) |
| 2026-11-18 | **Booking reference format (user): `MA-<BRANCH>-<DDMMYY>-<serial>`** | e.g. `MA-BAM-201126-003`. DDMMYY = appointment date in branch timezone. **Serial is continuous per branch and never resets** (user, migration 025: `appointment_ref_serials`, `app.ref_serial` pads to ≥3 digits without truncating); branches count independently. Existing refs were not renumbered (immutable; the 025 attempt that paused the guard was declined). Assigned by trigger `app.appointments_assign_ref` (migration 024), immutable, kept on reschedule. The website shows this ref to the patient (public API returns `ref`); top-bar search jumps to it. **Bhiwadi branch code changed BHW → BW** (invoice prefix MAY/BW; website slug map updated). Existing patient codes keep their old prefix (test patient MAY-BHW-00001) |
| 2026-11-18 | **In-app notifications** | `notifications` + `notification_reads` (migration 024); trigger `app.notify_external_booking` adds one per website/portal booking for its branch; RLS = appointments.view in that branch; Realtime → bell (unread badge, list, mark read) + toast on every open screen + unread count in tab title (`components/layout/notification-bell.tsx`) |
| 2026-11-18 | **Message Central + patient OTP portal** | `lib/integrations/messagecentral.ts` (VerifyNow: `POST /verification/v3/send`, `GET /verification/v3/validateOtp`; header `authToken` = the client's `MC_…` key directly; the token endpoint is not needed). Worker secrets `MC_CUSTOMER_ID`, `MC_AUTH_TOKEN`. Portal at **`/p`** (login `/p/login`): mobile number *or* patient ID → 6-digit code by SMS (WhatsApp option removed 2026-11-18) → `/p` "My record". Migration 026: `portal_otp_requests` (server-only; rate limits 3/15 min + 8/day per phone, 12/h per IP hash, 45 s resend cooldown, 5 guesses, 10-min expiry) and `public.portal_my_record()` (SECURITY DEFINER, hand-picked columns, no drafts/tentative, no staff contacts). Unregistered numbers get the same screen and no SMS (no enumeration, no wasted credits). First login creates the auth user (`<patient id>@portal.mayur.invalid`, `app_metadata.kind = patient`, nothing is emailed), links `patients.portal_user_id`, and signs in by redeeming an admin magic-link token server-side. `proxy.ts` keeps patients inside `/p` and staff out of it. RLS test: patient sees own record, stranger gets null, anon denied, OTP table unreadable. Bills/reports sections show empty states until M3/M4 |
| 2026-11-18 | **M3 billing core** | Migration 027: `document_series`, `invoices`, `invoice_items`, `payments`, `payment_splits`, `wallets`, `wallet_transactions` (append-only, balance by trigger, never negative), `day_closures`. All writes via SECURITY DEFINER RPCs with their own permission + branch gate (`app.billing_gate`): `create_invoice`, `record_payment`, `reverse_payment`, `void_invoice`, `adjust_wallet`, `close_day`; staff only SELECT via RLS; portal patients see their own non-void invoices, payments, wallet. GST math only in `lib/gst.ts` (CGST = SGST each rounded half-up; inclusive prices stay exact; rupee round-off); the DB re-checks arithmetic (lines add up, header = Σ lines, CGST = SGST, IGST xor CGST/SGST). **Numbering `BAM/26-27/0001`** (receipts `BAM/R/…`, advances `BAM/A/…`, credit notes `BAM/C/…`): GST caps invoice numbers at 16 chars so the branch `invoice_prefix` (MAY/BAM) is not used. Invoices are final at creation (no drafts); correction = void (manager, unpaid only) + new invoice. Default line mode = GST-inclusive (clinic price lists). Intra-state only for now (services supplied at the clinic). Rollback persona test 23/23. **GSTINs**: BAM 21CWQPS6868C1Z2, TNA 27CWQPS6868C1ZQ, BW 08CWQPS6868C1ZQ (check digits verified) |
| 2026-11-18 | **Credit notes + exports** | Migration 028: `credit_notes`, `invoices.credited_paise` (balance = total − paid − credited via PG17 `SET EXPRESSION`), `create_credit_note` RPC (billing.refund). Settlement rule: clear balance due first, remainder back to the wallet (cash/online refunds wait for Razorpay); a payment partly refunded this way can no longer be reversed; invoices with credit notes can't be voided. Fully credited invoices show "Credited". Portal record now includes invoices + wallet. Accountant CSVs at `/billing/export`. **Open for CA:** GST on advances (retainer invoices / receipt vouchers), confirm GSTR-1 B2CS layout. Rollback test 12/12 |
| 2026-11-22 | **Razorpay live keys received** | Client's live key id/secret (`rzp_live_…`) kept only in git-ignored `business/credentials/`; a generated webhook secret is there too. The client sets the Worker secrets `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` (Cloudflare → Workers → mayur → Settings → Variables and Secrets) and adds the webhook `https://mayur360.com/api/webhooks/razorpay` (was the workers.dev address before 24 Nov) (events `payment_link.paid`, `payment_link.expired`, `payment_link.cancelled`) in the Razorpay dashboard. Live keys are not used in local dev. |
| 2026-11-18 | **Razorpay (inert until keys)** | Migration 029: `payment_links`, `razorpay_events` (service-role only), `register_payment_link` (staff), `apply_razorpay_link_payment` (service_role only). Webhook verifies `X-Razorpay-Signature` (hex HMAC-SHA256 of the raw body) and dedupes on `x-razorpay-event-id`; 2xx once recorded, 5xx only on our failure. Undeclared Worker secrets break deploys, so RAZORPAY_* are declared and set to the placeholder `not-configured`; `razorpayConfigured()` requires an `rzp_live_/rzp_test_` key id. **Razorpay KYC website = https://madhaavaaesthetic.com** (needs Terms, Refund/Cancellation and Shipping/Delivery pages added; Contact + Privacy exist). Types regen: `node scripts/apply-generated-types.mjs <mcp-result-file>` |
| 2026-11-18 | **No WhatsApp sending; no PDF sharing by SMS/WhatsApp (client)** | User: "dont share the pdfs using the sms or whatsapp … completely remove the whatsapp sending functionality". Removed: WhatsApp OTP option on portal login (SMS only), "Send on WhatsApp" for payment links (copy link only; patients can pay in the portal). Plan/PRD updated: channels = SMS (Message Central, DLT templates) + email (Resend) + in-app/portal; invoices, Rx, quotations are printed/downloaded or emailed, never sent by SMS/WhatsApp. Kept: "WhatsApp" as a booking/lead *source* label (where the patient came from). `portal_otp_requests.channel` still allows 'WHATSAPP' in its check (harmless; the MCP won't run DROP CONSTRAINT) but nothing writes it |
| 2026-11-18 | **SMS only for OTP (client)** | User: "remove the sms messaging service, we will only use sms otp service". Message Central = OTP (portal login, optional OTP sign-offs) only. No SMS confirmations, reminders, welcome messages or payment links; notifications go by email (Resend) and in-app/portal. Nothing in code sent non-OTP SMS, so this changes the plan/PRD/agreement only |
| 2026-11-18 | **Session completion** | Migration 032 (additive): `package_instance_sessions.body_part_ids uuid[]` + `signoff jsonb` instead of link tables (the MCP refuses DELETE, so replace-sets are columns); `start_session_signoff` stores the OTP verification id server-side so a code can't be checked against another phone; `record_session_completion` completes or adds details. Settings → Booking rules now has switches for rupee round-off and OTP sign-off |
| 2026-11-18 | **Consultations & prescriptions** | Migration 033: `consultation_templates` (schema jsonb), `consultations` (one per appointment), `rx_templates` (doctor-owned or shared), `prescriptions` (patient_visible). Direct table writes under RLS (no money involved): clinical.view reads (doctor, manager, therapist, counsellor, pharmacist), clinical.create/edit writes (doctors + super admin); front desk/accountant see nothing clinical; patients see only visible Rx, never consultation notes. Template values are filtered to the template's fields (`lib/clinical.ts`, 9 tests). No medicines seeded (doctors' call). RLS persona test 9/9 |
| 2026-11-18 | **Care tasks / work orders (user request)** | Migration 035: `care_tasks` (procedure → technician/therapist, dispense → pharmacist, counselling → counsellor, investigation / follow-up / billing → front desk), `staff_notifications` (personal, Realtime), new **Technician** role, `tasks.create` permission (doctor, manager, front desk, counsellor). Assign to a person or a role-in-branch (everyone in the role is notified; the first to Start claims it). Assignee sees instructions, steps, settings, linked Rx/appointment/package session, the patient's latest consultation and earlier procedure reports; files a report (steps done, settings used, areas, products, outcome, complications); the requester is notified. Requester/manager can reassign or cancel. Hand-off buttons on the consultation page (Procedure → technician, Send Rx to pharmacy, Counselling, Other), Tasks on the appointment page, reports on the patient Clinical tab, /tasks inbox. RLS test 12/12 |
| 2026-11-18 | **Reference images re-analysed (user)** | Re-read the 9 saved screenshots (Cliniceo calendar, payments, treatment plan; TrueAtoms booking payment step, week calendar, customer profile, inventory, package session config, financial summary) for functions, not just layout. Gaps found → built now: face/photo markup + treatment-plan builder (migration 036), photos + compare. Still open from the images: billing tabs (payment transactions / credit notes / collections), month calendar + calendar search + DOC/THP row tags, patient KPI tiles + "note shown before appointments", payment step inside booking, package session-plan editor, financial summary report, inventory (M5) |
| 2026-11-18 | **Reference-image gaps closed** | Patient KPI tiles + `patients.alert_note` banner (migration 037; also "!" on calendar cards, consult and task pages); "Bill now" in booking confirm → prefilled invoice; calendar Month view, search, DOC/THP/TECH row tags; billing tabs Invoices / Payment transactions / Credit notes / Total collection (range, by method/branch/staff); package session-plan editor `/catalog/packages/[id]` (name, gap days, services by category; keeps total_sessions in step); Reports → Financial summary (presets + custom range; revenue/paid/pending/collected; stream donut; top items; by branch & source). Remaining from the images: inventory (M5) |
| 2026-11-18 | **Sold packages** | Migration 031: `package_instances` (unique per invoice line), `package_instance_sessions`, `package_instance_session_services`, `package_adjustments`; RPCs `activate_package` (billing.create, idempotent), `reschedule_package_sessions`, `link_session_appointment`, `complete_package_session`, `set_package_status`; trigger `package_session_follow` on appointment status. Planning math in `lib/packages.ts` (single source, like GST). Packages start on the invoice date automatically; the invoice page offers "Start package" if activation failed. RLS: staff with patients.view in the branch; portal patient sees own. Rollback test 13/13 |
| 2026-11-17 | **Website ↔ MAYUR booking integration** | Website = `d:\Freelance\madhav\madhaav-web`, repo `madhaavaaesthetic/madhaav-aesthetic-` (public), hosted on **Vercel** (auto-deploys `main`). MAYUR API: `GET /api/public/v1/availability?clinic&date`, `POST /api/public/v1/bookings` (server-to-server, `Authorization: Bearer WEBSITE_API_KEY`; Worker secret set; prod key kept in git-ignored `d:\Freelance\mayur\.env.website-key`; local `.env.local` has a different dev key). Clinic slugs → BAM/TNA/BHW (`new-delhi`→BHW). A website booking = 30-min Consultation, status scheduled, source website, patient matched by mobile or registered (source "Website"), treatment of interest + website ref in notes. Website capacity rule: only consultation/follow_up count, max `booking.slot_capacity` per slot per clinic. Website side (`src/lib/mayur.ts` + booking/slots routes) is inert until Vercel env `MAYUR_API_URL` + `MAYUR_API_KEY` are set, and falls back to the email flow on any MAYUR failure. **Website commit is local and unpushed** — the auto-mode classifier blocks pushing to the live site; user pushes. Tested: 8 rejection paths + success path (test patient MAY-BHW-00001 deactivated, 2 test bookings cancelled) |
| 2026-11-17 | **M2 scheduling rules** | Overlap is a **soft limit**: `booking.slot_capacity` (2) per provider, 1 per room, `capacity × providers` when no doctor chosen; `appointments.manual_slot` overrides. No appointment may *start* in a break; procedures > 120 min may *run through* a break (8-h transplants); shorter ones must fit one session. Times stored UTC, computed in branch timezone (`@date-fns/tz`). Status flow enforced in SQL (`app.appointment_transition_allowed`). Booking = `public.book_appointment` RPC so appointment + services are atomic. No-shows via pg_cron inside Postgres (Workers has no scheduled handler without a custom entry). Statuses `deleted`/`past_dated` from the PRD are modelled as cancellation + `needs_approval` instead |
| 2026-11-17 | **Git → Cloudflare auto-deploy (Workers Builds)** | Source: **private** repo `github.com/madhaavaaesthetic/MAYUR` (client-owned; `wearecrayora` = collaborator with Write, the `gh` login on the dev machine). Cloudflare Worker `mayur` connected via the Cloudflare GitHub app; trigger "Production (main)": install = auto (`pnpm install --frozen-lockfile`, Node 24, pnpm 10.33.3), build command empty, **deploy command `pnpm run deploy`**, `*.md` changes don't trigger builds. Build vars: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. **Keep `pnpm-lock.yaml` in sync** (run `pnpm install` after editing package.json) or CI fails. Build results show as GitHub checks on each commit. `.gitattributes` forces LF |
| 2026-11-17 | **DEPLOYED: https://mayur.madhaav-aesthetic.workers.dev** | Worker `mayur` on the client account. Redeploy: `pnpm run deploy` (NOT `pnpm deploy` — that is pnpm's own command). Auth: `pnpm exec cf auth login` (done once on the dev machine). First deploy of a new Worker needs required secrets in the same call: `pnpm exec cf deploy --secrets-file <tmp file outside repo>`; later deploys keep secrets (cf doesn't print them — verify with the MCP `GET …/workers/scripts/mayur/secrets`). Logs on (observability, query strings redacted), previewUrls off |
| 2026-11-17 | **Prototype hosting** on the client's Cloudflare account | workers.dev subdomain `madhaav-aesthetic` created via MCP → app URL will be `https://mayur.madhaav-aesthetic.workers.dev`. `cloudflare.config.ts` pins `accountId` to the client account and declares `NEXT_PUBLIC_SUPABASE_URL`/`_PUBLISHABLE_KEY` as `bindings.text()` and `SUPABASE_SECRET_KEY` as `bindings.secret()` (set via secrets API, never committed). Creating an API token via MCP is blocked by the auto-mode classifier → deploy auth = `pnpm exec cf auth login` (browser, client account), then `pnpm deploy` |
| 2026-11-17 | **Super admin = full control of everything** (user requirement) | Enforced by `app.has_perm()` (super_admin passes every module/action) + `app.accessible_branch_ids()` (all branches of the business). Verified by rollback test: 18/18 — edit/move/add/deactivate doctors, staff leave, hours, Sunday closure, breaks, holidays, rooms, branch details + new branch, services, branch prices, package activation, discount caps, settings, permission matrix. **Every new table's policies must keep using has_perm/accessible_branch_ids so this stays true** (re-run this test after each milestone) |
| 2026-11-17 | 017 split into 017 (additive, applied) + 018 (DROP POLICY, pending) | The Supabase MCP confirmation for destructive SQL was declined twice even after the user said "apply 017" — don't retry blindly; ask the user to approve the prompt or run 018 in the SQL Editor |
| 2026-11-17 | Home branch = **BAM, Berhampur, Odisha** (user) | Created via `supabase/bootstrap/20261117_madhaav_bam.sql`. State/GSTIN unconfirmed (Berhampur, Odisha vs Berhampore, WB) — ask client |
| 2026-11-16 | **M1 migrations written** | `supabase/migrations/2026111600000{1..5}_*.sql` + `20261116000016_ops_audit.sql`, syntax-checked with libpg-query (Postgres parser). Apply via Supabase MCP once its tools load in a fresh session, in filename order |
| 2026-11-16 | **RLS uses lookup helpers, not a JWT custom-claims hook** (supersedes §3.2 claims hook + §3.3 helper names) | `app.staff_id()`, `app.staff_business_id()`, `app.staff_role()`, `app.is_super_admin()`, `app.accessible_branch_ids()`, `app.has_perm(module, action)`, `app.patient_id()` — security definer, read `staff_profiles` by `auth.uid()`. Policies call them as `(select app.fn())` so they run once per statement. Why: deactivating staff revokes access instantly; no dashboard Auth-hook step; no stale claims after role/branch edits. `app` schema is not exposed by the Data API |
| 2026-11-16 | **Patient master is business-wide; branch scoping applies to operational data** (supersedes M1 exit check "branch A staff cannot read branch B patients") | One patient = one record across branches (PRD "unified patient record"). Appointments, invoices, stock etc. are branch-scoped from M2 on. Patient code still encodes the registering branch |
| 2026-11-16 | Schema details settled in M1 | Patient phone (E.164) unique per business; dependents may have no phone and link to a guardian via `patient_family`. Phone changes need `patients.change_phone` (DB trigger). Patient code + registering branch are immutable. Package session services use a join table (`package_session_template_services`) instead of `uuid[]`. Permission matrix seeded in migration 003 (super_admin implicit). Audit trigger logs only changed columns on UPDATE and derives business from branch |
| 2026-11-16 | **RESOLVED: new Supabase project in Mumbai** | Client created `fhvizzdeyxtbstxqhted` in `ap-south-1`. JWT signing key: ECC P-256 (ES256), kid `d885cff0-f5bb-4d8a-ba78-1737ffc36210`, verified via JWKS. `.mcp.json` + `.env.local` switched; publishable + secret keys verified against the live API. The Sydney project `xfbgktmvozvfysdnydka` is retired — client should pause/delete it in the dashboard. DB password for the new project not yet in `.env.local` (only needed for CLI migrations) |
| 2026-11-16 | **Supabase project is in Sydney (`ap-southeast-2`), not Mumbai** (superseded by the row above) | Found from the pooler host `aws-1-ap-southeast-2.pooler.supabase.com`. Region can't be changed after creation. Plan wanted `ap-south-1` for latency (~10–20 ms vs ~150 ms from India) and DPDP data residency. **Decision pending with client** — recreate in Mumbai while the DB is still empty. If recreated: update `.mcp.json` project_ref, `.env.local`, and this log |
| 2026-11-16 | M1 scaffold done (vinext) | Top-level `app/` (no `src/`), `proxy.ts`, pinned versions, Tailwind v4 tokens from DESIGN.md in `app/globals.css`, DM Sans + Playfair via `next/font/google`, Supabase clients in `lib/supabase/{server,client,admin,proxy,env}.ts`, statuses in `config/statuses.ts`. `pnpm build`, `tsc`, dev server all verified. Git initialised, nothing committed yet |
| 2026-11-16 | No Docker → cloud dev database; no Prisma | §3.1 |
| 2026-11-16 | **Cloudflare + Supabase now on client account** | Cloudflare MCP re-authed as `macaaestheticthane@gmail.com`, account id `e8a1d98ced2fdbf012c3325e9f2178d3` (only account visible). Supabase MCP OAuth done, status Connected for project `xfbgktmvozvfysdnydka`. Region/env of the Supabase project still to confirm once tools load |
| 2026-11-18 | **Consent manager + photo gate + photo export** | Migrations 038–039. `consent_documents` (photo / treatment / procedure-specific (linked service) / general; en, hi, or, mr; draft → published → archived; one published per kind+language+service; published text frozen by RLS, new versions copy the old text; `publish_consent_document` archives the previous version and numbers the new one). `consent_acceptances` append-only: exact version, method signature (vector strokes, normalised 0–1) / SMS OTP (Message Central, `consent_otp_requests` holds the verification id, the code never reaches the DB) / staff-witnessed paper form, signer + relation, capturing staff and branch. **Photo gate** (`app.photos_consent_gate` trigger): once any photo consent is published, a photo row needs the patient to have accepted a currently published photo consent; refused uploads are removed from Storage (policy `clinical_photos_delete_orphan`: uploader, own object, no photos row). Capture = patients.edit or photos.create; manage = settings.edit (super admin always). Photo export: browser canvas (eye bar or pixelate boxes dragged on the photo, tiled + corner watermark), logged in `photo_exports` (purpose, watermarked, anonymised, who) before the download; marketing/conference exports must be anonymised; needs photos.export. RLS persona test: gate blocks before signing and again after a new version, published text not editable, doctor can capture/export but not publish, accountant cannot capture/export, capturer cannot be spoofed, acceptances not editable. UI: Settings → Consent forms, patient Consents tab (status per current form, capture dialog, signed records with signature preview), Photos tab gate message + Export |
| 2026-11-21 | **Client SOP manuals adopted (user request)** | `sop/` holds SOP manuals v1.0 (Nov 2026) for Receptionist, Doctor, Technician, Accountant, Admin/HR, Center Head. Mapped in PRD §6.17: SOP designations → roles (Center Head = `branch_manager`, Receptionist = `front_desk`, Inventory in-charge = `pharmacist`, new Admin/HR = `hr_admin`, Housekeeping has no login), the 11-step patient journey, mandatory fields (registration medical history, consultation 9 steps, treatment record SOP 4.4, digital payment reference) and 15 new capabilities (checklists, equipment register, sterilisation/BMW registers, incidents, complaints, feedback, audits, HR attendance/leave/training/SOP acknowledgement, financial closure, daily/monthly MIS). Gates are enforced in the database. Build plan: milestone M-SOP, phases S1–S5. Note for the client: much of S2–S5 (HR, registers, audits) goes beyond the original agreement scope ("extra features billed separately") |
| 2026-11-21 | **SOP S1 gates live (migration 042)** | Gates are DB triggers so no screen can skip them: `appointments_sop_gate` (check-in/engaged/completed need the medical-history declaration; procedure engaged/completed need consents (`app.consent_gaps`) and completed needs a treatment record; consultation completed needs a consultation), `consultations_sop_gate` (6 SOP confirmations, chief complaint, assessment/diagnosis, follow-up or next step), `package_sessions_treatment_gate`, `care_tasks_procedure_gate`, `payment_splits_ref_gate`. `record_treatment(p)` is the only way to write `treatment_records` (append-only) and does consent + machine checks, FEFO consumption, session completion, task closure and the reception follow-up task in one transaction. Legacy CSV imports skip the declaration (relaxed schema) and are caught at check-in. Persona test: all 15 checks pass |
| 2026-11-21 | **Colours follow the MAYUR logo (client request: "not similar to Cliniceo")** | Only colour tokens changed in `app/globals.css` (DESIGN.md v3 note): royal blue primary, deep peacock-navy sidebar, teal / green accents, gold, cool blue-grey neutrals; warm cream / cocoa / ember removed. Layout and components unchanged; status colours unchanged |
| 2026-11-21 | **File storage stays on Supabase Storage; Cloudflare R2 later if needed (user: "use R2 if required")** | Clinical photos and SOP files use Supabase Storage because its RLS policies reuse the same staff permission functions (business folder, photo consent, signed URLs). R2 would need that access checking rebuilt in Worker code. Revisit when photo volume grows (R2 has no egress fees); the storage calls are isolated (`photo-upload`, `signPhotos`, SOP links) so a move is contained |
| 2026-11-23 | **Patients see Madhaav Aesthetic; MAYUR is the clinic's internal software (client request)** | The patient portal, login, sign-up, self-reschedule page, PWA manifest/icons and every patient document (invoice, credit note, quotation, prescription) use the Madhaav Aesthetic logo and a warm vermilion/ember palette (`.theme-madhaav` token scope in `app/globals.css`; staff app stays MAYUR blue). Documents end with "Thank you for choosing Madhaav Aesthetic" and a small "Powered by MAYUR" mark (`components/brand/madhaav.tsx`) |
| 2026-11-23 | **EMI payments (client request; provider Savein)** | Migration 064: payment method `emi`; `emi_plans` (provider, loan/application no., financed, down payment, tenure, EMI, interest, processing fee, first due date, status) + `emi_installments`. `record_payment_with_emi` records the payment and builds the monthly schedule in one transaction; `update_emi_installment` (billing.edit = reception, accountant, branch manager; waiving needs billing.approve); `close_emi_plan` (billing.approve). Reversing the payment cancels the plan. Cron `mayur-emi-reminders` (09:00 IST) notifies the patient 3 days before and on the due day and sends staff an overdue digest. The invoice prints the EMI details, schedule and the note that the full balance is payable whether or not all sessions are taken; Billing → EMI tab lists plans; the portal shows the plan, next instalment and overdue warnings |
| 2026-11-23 | **Patient self sign-up + portal consent signing (client request)** | `/p/join`: SMS code → details → health → privacy → account → booking. The proof of the number is the Message Central-verified `portal_otp_requests` row; with no patient yet it is a single-use, 30-minute ticket (cookie `mayur_join`), and the phone always comes from that row. Limits: per number (shared with sign-in), 6 sends/hour per network, and a clinic-wide cap of 40/hour and 200/day on codes to new numbers to protect the SMS budget; honeypot field. No schema change (a migration adding `registered_via` was declined; "Registered online" is a tag plus a note). Existing patients keep their history current at `/p/me/health` (resets the staff review). `/p/consents` lists the published forms an upcoming visit needs (general always; treatment + service-specific for procedure visits; photo optional) and records a vector signature with `evidence.via = "patient_portal"`. Reception prints a per-branch QR poster from Settings → Branch. Recommended next: Cloudflare Turnstile on `/p/join` once a site key exists |
| 2026-11-23 | **Health check: Worker CPU limit (random 503s)** | Cloudflare logs showed "Worker exceeded CPU time limit" on 15 of 400 requests, all during bursts. Pages use ~16 ms CPU (p90 45 ms, dashboard up to 220 ms) and the account behaves like the Workers Free plan (~10 ms per request). Code fix: `components/ui/link.tsx` stops prefetching every visible link (10–20 full renders per page view) and warms a page only on hover / touch; after the deploy 0 CPU errors and pages load in ~2 s instead of 4–5 s. **Still required before go-live: Workers Paid plan** (§Phase 0 already lists it) — the client buys it in the Cloudflare dashboard (Workers & Pages → Plans). Also: stock-transfer notifications linked to a missing page (migration 066); portal tab titles said MAYUR; tabs left open across a deploy reload once instead of breaking |
| 2026-11-24 | **Invoice edit (client request)** | Migration 067 (applied by the client in the SQL editor): `update_invoice` corrects an unpaid invoice — lines, discounts, salesperson, revenue source, notes — keeping the number, date, patient and branch. Refused once there is a payment, credit note, started package, open payment link or paid incentive, or the day is closed (super admin excepted); those go through a credit note. Every edit needs a reason; the old version is stored in `invoice_revisions` and shown as "Edit history" on the invoice. Product stock is returned and re-taken; unpaid incentives are recalculated; the patient gets a "Bill updated" notification. UI: Edit button on the invoice → `/billing/[id]/edit` (the invoice builder in edit mode). Quotations already supported edit (draft) / revise (new version); an Edit/Revise button now sits at the top of the quotation |
| 2026-11-24 | **Staff salaries on a 30-day cycle (client request)** | Migration 067: `staff_salaries` (monthly gross, PF/ESI/professional tax/TDS, bank or UPI, PAN, UAN; history by effective date), `payroll_runs` (one branch, exactly 30 days), `payslips`. Per-day pay = monthly gross ÷ 30; unpaid days suggested from approved unpaid leave + days with no check-in (only when attendance is recorded) and editable in half days; extra additions / deductions per payslip. Draft → finalised (staff see their payslip under My account → My payslips) → paid (date, method, reference; staff notified). New permission module **payroll** (view / edit / approve): Super Admin always, **Admin / HR** ("clinic admin") all three. UI: Salaries in the sidebar (`/payroll`), pay cycle page, printable payslip on the Madhaav letterhead. Test data: staff "TEST Payroll Staff" with a paid November cycle |
| 2026-11-24 | **Custom domain mayur360.com (bought by the client on Cloudflare Registrar)** | Zone `a10a2b9d787e62be9a9b38bbf5496548` on the client account. Worker `mayur` attached as a Workers Custom Domain on the apex (Cloudflare manages the DNS record and certificate). `www` → apex by a single 301 redirect rule at the edge (proxied AAAA 100:: placeholder). Zone hardening: Always Use HTTPS, min TLS 1.2, TLS 1.3, SSL Full (strict), Automatic HTTPS Rewrites; Email Obfuscation off (it rewrites HTML and can break hydration); DNSSEC on. HSTS and other security headers stay in `proxy.ts`. `APP_URL=https://mayur360.com` (text binding) is the origin for every link the app hands out (`lib/site.ts`). Browser GETs to `*.workers.dev` 301 to mayur360.com; `/api/*` on workers.dev still answers so the Razorpay webhook and the website keep working until they are switched. Email: Resend domains mayur360.com and madhaavaaesthetic.com are verified; DMARC `p=none` monitor record added for mayur360.com (tighten to quarantine after a few weeks of clean mail); `RESEND_API_KEY` Worker secret + `.env.local`; `RESEND_FROM="Madhaav Aesthetic <no-reply@mayur360.com>"`. **Client to switch:** Razorpay webhook URL, Vercel `MAYUR_API_URL`, Supabase Auth → URL configuration (Site URL https://mayur360.com) |
| 2026-11-24 | **Email senders + single address** | Client decision: patient emails from `Madhaav Aesthetic <no-reply@madhaavaaesthetic.com>`, staff emails from `MAYUR <no-reply@mayur360.com>` (both domains verified in Resend). `lib/integrations/resend.ts` `sendEmail({ audience })` picks the sender from the audience so no caller can mix them up; env `RESEND_FROM_PATIENTS` / `RESEND_FROM_STAFF` (`RESEND_FROM` retired). Website (Vercel `MAYUR_API_URL`) confirmed calling mayur360.com; Razorpay webhook moved by the client; `workersDev: false` — mayur.madhaav-aesthetic.workers.dev no longer answers. Still with the client: Supabase Auth URL configuration, public sign-up off, leaked-password protection on |
| 2026-12-01 | **Branch isolation (client report: Center Head saw other clinics)** | Migration 069. Branch tables were already scoped by `app.accessible_branch_ids()`, but patient- and staff-owned tables were scoped by business only (patients, patient_family, wallets, photo_exports, clinical-photos files, staff_profiles, staff_branches, staff_off_days, staff_checklists, staff_conduct_notes, training_records, sop_acknowledgements, commission_payouts, staff_targets; functions patient_data_export, adjust_wallet, start/tick_staff_checklist). Now: a patient is visible at the branch they registered at and every branch where they had an appointment, invoice or shop order (`patient_branches`, kept by triggers), or that a super admin shared them with (patient page → Record → Branches); a staff member is visible if their home/extra branch is one of yours, they report to you, or they are a super admin. Super admin unchanged. Registering a number that exists at another branch says which branch (`patient_phone_conflicts`), never shows the patient. Applies to every non-super-admin role. |
| 2026-12-01 | **OTP provider: Message Central → 2Factor (client)** | `lib/integrations/twofactor.ts`. MAYUR generates the 6-digit code and 2Factor delivers it (`GET /API/V1/{key}/SMS/{mobile}/{otp}/OTP1`); the stored verification id is a signed token (`2f1.<expiry>.<nonce>.<HMAC>`), 10-minute validity, 5 guesses per code counted in `otp_attempts` (migration 070, service role only). Worker secret `TWOFACTOR_API_KEY`, text `TWOFACTOR_OTP_TEMPLATE=OTP1`; `MC_*` secrets to be deleted after deploy. Same call sites: portal login, join, consent OTP, package session sign-off, treatment sign-off. |
| 2026-12-01 | **New Madhaav Aesthetic Clinic logo (client)** | Maroon/gold logo (WhatsApp JPEG 30 Nov) cut out to transparent PNG: `public/brand/madhaav-logo.png` (900×459), `madhaav-mark.png`, portal icons `public/p/icon-192/512.png`; portal SW cache v3. MAYUR logo untouched. |
| | *(append here)* | |

---

## 17. Progress tracker (tick as completed)

### Phase 0 — Accounts
- [~] Cloudflare account + domain — client account `e8a1d98ced2fdbf012c3325e9f2178d3` (macaaestheticthane@gmail.com) connected via MCP; domain not yet added
- [~] Supabase staging + prod projects (ap-south-1) — Mumbai project `fhvizzdeyxtbstxqhted` (client account) in use for development; second env project not yet created
- [x] SMS OTP — 2Factor.in since 2026-12-01 (was Message Central); used **only for OTP** (no SMS notifications, no WhatsApp)
- [ ] Razorpay keys + webhook secret
- [ ] Resend domain verified
- [~] GitHub repo `madhaavaaesthetic/MAYUR` (private, Workers Builds deploys `main`); branch protections not set
- [ ] Client inputs collected (branches/GSTINs, prices, staff, caps, consents, legacy data)

### M1 — Foundation
- [x] Scaffold (vinext) + design tokens + fonts + Supabase client helpers + session proxy + env template — build/typecheck/dev verified
- [ ] shadcn/ui init (check it works with vinext/Vite)
- [x] Supabase region decision — new Mumbai project `fhvizzdeyxtbstxqhted`; app + keys verified (MCP re-auth pending)
- [x] Cloudflare deploy pipeline: Workers Builds on push to `main` (`pnpm run deploy`), live at https://mayur360.com (old workers.dev address redirects)
- [x] Migrations 001–005, 016 applied to Mumbai project (2026-11-17); RLS persona test 21/21 passed (rolled back, no residue)
- [x] Migration 017 (additive advisor fixes: 13 FK indexes, revoke `rls_auto_enable` API access, `patients.code` default) applied
- [~] Migration 018 (policy split) **deferred** → `supabase/deferred/policy_split.sql`. The MCP auto-declines DROP POLICY here (3 attempts, user approved in chat). Pure performance; apply via SQL Editor some time, then re-run the RLS tests
- [x] **M1 app (2026-11-17):** staff email+password login (`app/(auth)/login`, staff-access check after password), `proxy.ts` route guard with `?next=`, `lib/auth/staff.ts` (`getStaffContext`/`requireStaff`/`requirePermission`/`can`, branch cookie), admin shell (teal sidebar with ember active rail + "Soon" items, glass top bar with patient search, branch switcher, account link, sign-out), dashboard (KPIs + super-admin setup checklist), Patients (list/search/pagination, register → auto code, profile with tabs + change history, edit with phone lock, deactivate), Staff (list, add/edit, extra branches, deactivate, **create login** via admin API with one-time temp password), Settings (branch cards, branch details/GSTIN/address, weekly hours + breaks editor, rooms, holidays, add branch, booking rules), Services & Packages (editable per-branch ₹ price grid, duration, GST, active), Audit log (super admin), Account (change password). tsc + `pnpm build` clean; all protected routes redirect to login
- [x] Super-admin logins exist (2026-11-17): **Madhaav Admin — macaaestheticthane@gmail.com** (requested by user, home BAM; sign-in verified: sees 3 branches, 23 services, audit log) and **Clinic Admin — support@madhaavaaesthetic.com**. Further logins via Staff → Create login, or `scripts/bootstrap-admin.mjs`
- [x] Patient CSV import (`/patients/import`: header auto-mapping with common Indian spreadsheet names, DD/MM/YYYY dates, preview with per-row problems, server re-validation, in-file + existing-phone dedupe, 200-row batches, max 5,000) + export (`/patients/export`, formula-injection safe) + template. Parser/mapping unit checks 10/10
- [x] Patient OTP portal login + My Record (`/p`, Message Central SMS, migration 026) — real SMS login verified by the user 2026-11-18. **Later (user): polish portal + portal-login UI**
- [ ] M1 still open: in-browser click-through (Chrome extension not connected)
- [x] Migration 019 `working_hour_breaks` (split shifts 10–13 & 16–20) applied
- [x] `db/types.ts` generated; Supabase clients typed with `Database`; tsc clean
- [x] Website import (`supabase/bootstrap/20261117_madhaav_website_import.sql`): 3 branches BAM/TNA/BHW with addresses + phones, hours + breaks, 8 rooms, 22 settings, 4 doctors (no logins yet), 6 categories, 23 services, 8 inactive draft packages. No prices (website ranges are market estimates)
- [ ] Client to confirm (GSTINs received + applied 2026-11-18): branch codes TNA/BW, rooms, GST rates/SAC (CA), Dr. Mannu Singgh as super admin + email for his login, doctors' branch coverage, real prices
- [x] Staff auth + permission matrix + proxy guard (permissions read per request; no JWT claims hook needed)
- [x] Patient OTP auth (MC) + rate limiting
- [~] Settings: branches/rooms/hours/holidays done; equipment screen pending
- [x] Staff CRUD + role/branch assignment
- [x] Patients: list/search/create/edit/profile shell/import/export
- [x] Audit log viewer
- [ ] M1 exit checks pass on staging

### M2 — Scheduling
**Status 2026-11-17:** core scheduling built and live (migrations 020–022, slot engine, calendar, wizard, detail, no-show job). Reminders blocked on Message Central + Resend accounts.
- [x] Migration 020 appointments (+ services, status history, transition rules, past-dated approval, same-branch room/equipment checks; RLS incl. portal patient) — rollback test 14/14
- [x] Migration 021 `public.book_appointment` atomic RPC (SECURITY INVOKER) — rollback test 6/6
- [x] Migration 022 pg_cron `mayur-mark-no-shows` every 15 min, grace `booking.no_show_grace_minutes` (120) — tested
- [x] `lib/slots.ts` + `lib/time.ts` + `lib/scheduling.ts`; `pnpm test` (tests/*.test.mts, 33 checks)
- [x] Booking wizard `/appointments/new` (find / quick-register / enquiry hold → services → doctor, room, 14-day strip + slots, manual override → confirm)
- [x] Calendar `/appointments`: resource day view (providers × time, break shading, lanes), week, list, approval queue, legend filters
- [x] Detail `/appointments/[id]`: status actions by state, reschedule (slot picker), cancel with reason, approve, history
- [x] Patient profile Appointments tab; dashboard "Today"
- [ ] Reminders/outbox (migration 014 shape) + Resend email + in-app — **needs Resend account/keys** (no SMS/WhatsApp)
- [x] Realtime: migration 023 publishes appointments + patients; `components/layout/live-refresh.tsx` refreshes the open screen (RLS-filtered, per branch, Live dot) — verified INSERT+UPDATE events
- [x] Drag-and-drop reschedule on the day calendar (2026-11-18, `day-board.tsx`): drag along a row = new time, onto another provider row = reassign; snaps to `booking.slot_minutes` from opening time; server re-checks via `rescheduleAppointment` (same rules as the dialog); manual-slot holders get a "book anyway" prompt; only tentative/scheduled/confirmed move; optimistic with revert + error banner. Desktop only (touch uses the reschedule dialog)

- [x] Booking wizard (drafts/enquiry hold, manual slot)
- [~] Resource calendar day/week/list + legend filters (month view pending)
- [x] Detail page: status flow, reschedule (modal), cancel; drag on day calendar
- [x] Check-in + outstanding-dues banner on the appointment page
- [ ] Migration 014 + template manager + event config
- [ ] Outbox + cron + Resend email + delivery webhooks (no SMS/WhatsApp)
- [ ] Message history + manual send
- [x] No-show cron + past-dated approval
- [ ] M2 exit checks

### M3 — Billing
- [x] Billing schema = migration 027 (plan's "010") + `lib/gst.ts` + `lib/money.ts` + `lib/invoice.ts`; 52 unit checks. **CA review of the test pack still pending**
- [x] Invoice create: `/billing/new` standalone, from patient Billing tab, from appointment ("Bill this visit", prefilled services + doctor); discount caps (service/package → category → global) with `billing.discount_override`
- [x] Split/part payments + receipt numbers (receipt PDF pending); reverse payment (manager); void unpaid invoice (manager)
- [~] Wallet: advance/top-up, pay-by-wallet, ledger on patient Billing tab, manager adjust (credit/deduct with reason), refunds from credit notes; balance import/export pending
- [~] Razorpay (migration 029, built inert until keys): payment links for invoice balance/advance (`lib/integrations/razorpay.ts`), share via copy/wa.me, webhook `/api/webhooks/razorpay` (HMAC on raw body, `razorpay_events` once per event id, `apply_razorpay_link_payment` idempotent, excess → wallet, recorded even on closed days). **Needs from client:** key id/secret + webhook secret (Worker secrets now hold the placeholder `not-configured`), webhook URL set in dashboard with event `payment_link.paid` (+ expired/cancelled). Pending: portal checkout (orders), refunds via API
- [x] Credit notes (migration 028, `BAM/C/26-27/0001`): proportional GST reversal via `creditNoteSplit` (full credit nets to zero), settles against balance due first then refunds to wallet; printable note; billing.refund
- [ ] Retainer/advance invoices — **needs the CA**: GST on advances for services (receipt voucher + adjustment). Advances currently sit in the wallet with a receipt only
- [x] Portal "Bills & payments" shows invoices, dues and wallet; **patients pay their own bills online** (user request 2026-11-18): "Pay ₹X online" → Razorpay hosted checkout via payment link (reused within 20 h for the same balance), back to `/p?paid=<invoice>`; recorded only by the webhook; invoices in Realtime so the portal/billing refresh themselves (migration 030)
- [~] Printable GST tax invoice (browser print, amount in words, rate-wise GST summary); PDF download/email pending (no SMS/WhatsApp sharing)
- [x] `/billing` day view: invoiced, collected by method, outstanding, day close; **accountant CSV exports** (`/billing/export`, billing.export): invoice register, invoice lines, GST rate-wise B2C summary, SAC summary, credit notes, collections
- [ ] M3 exit checks

### M4 — Packages & Clinical
- [x] Care tasks / work orders with personal notifications (user request 2026-11-18, migration 035)
- [ ] Migrations 007–009 + catalog screens + caps
- [x] Package sale + auto-schedule + reschedule-shift + adjustments (2026-11-18, migration 031): a package line on an invoice activates `package_instances` with sessions planned from the session plan (`lib/packages.ts`, 17 tests incl. the exit check); Move shifts later unbooked sessions by the same days, completed/booked never move; Book opens the wizard prefilled and links the appointment; appointment completed → session done (package completes itself), cancelled → pending, no-show → missed; pause/resume (front desk), discontinue (manager); append-only `package_adjustments`; patient Packages tab with progress; portal "My packages"
- [x] Session completion + body areas + sign-off OTP (2026-11-18, migration 032): 36 default body areas seeded (13 groups); Complete panel with grouped body-area chips + notes; optional patient sign-off by SMS OTP (setting `packages.signoff_otp`, off by default; server validates against the verification it stored); details can be added to sessions completed via their appointment. Consumption stub waits for M5
- [x] Consultation templates + screen (2026-11-18, migration 033): form schema as data (3 starter forms: dermatology, hair & scalp, aesthetic); `/appointments/[id]/consult` with dynamic fields, diagnosis tags, advice, follow-up; patient Clinical tab
- [x] Rx templates + printable Rx (2026-11-18): medicine rows with frequency/route suggestions, apply/save templates (own or shared by super admin), letterhead print at `/prescriptions/[id]` (appointment → Consultation & Rx → Save & print = 2 clicks); patient-visible Rx in the portal with print (`portal_rx_header`, migration 034). No SMS/WhatsApp sharing
- [x] Treatment plan builder with **face markup** (2026-11-18, migration 036; Cliniceo treatment-plan screen): procedures with parameter presets (peel type/concentration, filler product/ml, laser device/fluence/spot…), body-area chips, sessions, price, cost summary; markup editor (arrow, pen, circle, text, numbered pins linked to procedures, colours, undo) on the patient photo or a face/scalp diagram, stored as vector data; plan → prefilled invoice
- [x] Photos (migration 036): private Storage bucket `clinical-photos` ({business}/{patient}/…), phone-camera upload resized in the browser, consent confirmation required (DB check), patient Photos tab with before/after compare slider, annotate via treatment plans. Watermark + identity-mask export and the consent-version gate done 2026-11-18 (migrations 038–039)
- [x] Consent manager + acceptance capture (2026-11-18, migrations 038–039): versions, publish/archive, 4 languages, signature / SMS OTP / witnessed capture, patient Consents tab. Client to supply final consent texts (a photo-consent starter text is prefilled)
- [ ] M4 exit checks

### M5 — Inventory
- [x] Migration 011 (as 040–041, 048) + products/vendors + opening stock — `/pharmacy` Products (SOP 7.1 categories seeded, storage instruction, minimum stock per branch, rack), Vendors, Count & write-off → Opening stock (2026-11-21)
- [x] PO → GRN → batches — draft PO → approval by someone else → sent → receive with batch / expiry / free qty / MRP and the 4 SOP receipt checks; direct receipt without PO; partial receipts close the PO when complete; purchase price history per product (2026-11-21)
- [x] Stock overview + alerts + digests — Stock tab (on hand excl. expired, minimum, next expiry, expiring ≤90 d, expired, value at cost), Alerts tab (below minimum / expiring ≤30 d / expired on shelf), daily 09:00 IST alert to inventory in-charge + Center Head (pg_cron `mayur-stock-alerts`), product page with batches and movements (2026-11-21)
- [x] Transfers with in-transit — request from another branch or send directly; dispatch FEFO; in transit until received; short receipts need a note (2026-11-21)
- [x] Pharmacy POS + Rx fulfilment + FEFO — products in the invoice builder ("Sell products"); Dispense Rx tab → `/billing/new?rx=` matches medicines to products by name / salt, saves the invoice, marks the prescription dispensed and closes any dispense task; stock taken FEFO, expired batches excluded; voiding restocks (2026-11-21)
- [x] Internal orders + recipes + session consumption wiring (2026-11-21, migration 049): standard consumables per service prefill the treatment record (tick "save as standard" to update them from what was used); consumables come off stock FEFO with the treatment record; Issue stock to a person or room (`issue_stock`, movement internal_issue, closes the linked staff request); waiting-time on day-board cards (red after 20 min, SOP 6.1)
- [x] Write-offs + stock take — Count & write-off tab (stock take records system vs counted for the variance report; write-off reasons expired / damaged / lost / sample; corrections need pharmacy.approve) (2026-11-21)
- [ ] M5 exit checks

### M-SOP — SOP compliance
- [x] SOP manuals analysed; PRD §6.17 (designation → role map, journey, gates, 15 new capabilities) + this plan updated (2026-11-21)
- [~] S1 roles + permissions + mandatory fields + journey gates — done 2026-11-21 (migration 042, all gates enforced in the DB and RLS-persona tested): roles relabelled (Center Head, Receptionist, Pharmacist / Inventory in-charge) + new Admin / HR; permissions `clinical.treat` / `clinical.consent` (doctor, therapist, technician), accountant billing + inventory, Center Head operations / audits / HR approval; medical-history declaration required at registration (gender, DOB, source too) and before check-in / consultation; consultation SOP checklist + next step; treatment record `/treatments/new` (SOP 4.4 + preparation & infection control, machine required by service type, consumables out of stock FEFO, follow-up task to reception) — required to complete procedure appointments, package sessions and procedure tasks; consent-before-treatment gate; clinical consents only by clinical staff; UPI/card/bank need a transaction reference; per-service protocol / preparation / aftercare / machine type (Super Admin) at `/catalog/services/[id]`. Pending in S1: preparation text in the booking wizard, patient-journey stepper on the appointment page
- [~] S2 daily operations — done 2026-11-21 (migration 043, RLS-persona tested 16 checks): `/operations` Today (opening / midday / closing checklists seeded from the SOP tables, Center Head sign-off; closing sign-off required before day close), Equipment (register, daily 7-item check before first use, failed check or malfunction report → out of service + Center Head alert, repair / retire by Center Head only, service & calibration due dates, per-machine register `/operations/equipment/[id]` with usage log), Registers (sterilisation cycles with expiry — treatment records referencing a pack are checked against it; biomedical waste by colour category), Issues & requests (report damage / malfunction / shortage / concern / suggestion → Center Head resolves; stock requirement → inventory in-charge), Emergency (branch numbers + protocol). Purchase orders need approval by someone other than the raiser before sending/receiving; receipts go through `receive_stock_verified` (quantity, product, batch/expiry, packaging). Pending: waiting-time timer on the day board, PO / GRN / stock-request screens (with M5 inventory UI)
- [x] S3 quality — done 2026-11-21 (migrations 044–045, RLS-persona tested 12 checks): `/quality` Complaints (SOP 8.3 eight steps enforced in order: registered → Center Head informed automatically → doctor review for clinical complaints → investigation → resolution → patient communication → close), Incidents (7 types incl. data breach and referral; doctors notified for clinical ones, management for severe / data breach; equipment malfunction takes the machine out of service; close needs doctor review for clinical incidents plus root cause and preventive action), Feedback (4 ratings + recommend; recorded on completed appointments; ≤2 alerts the Center Head), Audits (6 SOP audit templates with their frequencies and owners, audit schedule with due status, non-compliances become observations → assign owner / action / target date → done by owner → verified by someone else → closed). `app.notify_staff` maps non-task kinds to `system` (the kind check only allowed task kinds)
- [x] S4 HR — done 2026-11-21 (migration 046, RLS-persona tested 13 checks): `/hr` My day (check-in with the 10-min-before-opening + 5-min-grace rule, late minutes, repeated-late alert after 3 in 30 days to Center Head / HR / reporting manager; two lunch batches — the last receptionist can't go on break; check-out needs a handover note), leave (Fri–Sun only emergency/sick, planned leave ≥ 3 days notice, decided by reporting manager / Center Head / HR, never self), shift changes, Team (who is in, reception-covered badge, approvals), Training register (equipment training authorises a machine type — treatment records on a machine need it, setting `hr.equipment_training_required`), Staff files (reporting manager, joining 10-item and exit 7-item checklists, conduct log), SOP acknowledgements (6 manuals v1.0 uploaded to the private `sop-documents` bucket; every role must open, read and sign theirs before MAYUR shows anything else; signing also adds an SOP training record), Monthly report + CSV export for salary
- [x] S5 finance & MIS — done 2026-11-21 (migration 047, RLS-persona tested 8 checks): Billing shows the Daily financial closure for the day (system figures by method, invoices, discounts, credit notes / reversals / voids, package sales & sessions, pending; cash counted vs system — any difference needs a note and alerts the Center Head + super admins; 5 SOP confirmations; cash handed over to). "Every service billed": completed visits with services but no invoice / package session are listed and block the closure until billed or waived with a reason (Center Head). `close_day` now needs the financial closure and the signed-off closing checklist; on close, super admins get the Daily Branch Performance Report (`/reports/daily`, 8 SOP figures). `/reports/monthly` Monthly MIS: revenue, service performance, conversion, inventory consumption / write-offs / stock-take variance, discounts / credit notes / outstanding, attendance, feedback / complaints / incidents, audit actions. Enquiry figures use appointment holds until the M6 enquiry pipeline
- [x] M-SOP exit checks (2026-11-21, database persona tests): registration without the medical-history declaration can't check in; consultation can't save without the SOP steps; a session / procedure can't complete without the SOP 4.4 record or with missing consent; a faulty machine can't be booked or used; the day can't close without the signed closing checklist and financial closure; staff see only the SOP acknowledgement until they sign. Not yet clicked through in the browser with real staff logins

### M6 — Growth
- [x] Enquiry pipeline + forwarding — done 2026-11-21 (migrations 050–051, persona-tested): `/enquiries` pipeline by stage, follow-ups due, all (search / stage filter), counts and month conversion; record an enquiry (source, requirement, services, counsellor, follow-up date required while open, lost needs a reason); follow-up log (call / visit / message / note; stage and quotation changes logged automatically); counsellor notified on assignment; an enquiry links to the patient by mobile automatically (either order) and "Register as patient" prefills the form. Doctor → counsellor: "Forward to counsellor" on the consultation page creates a doctor-sourced enquiry for the patient. Daily branch report counts real enquiries, enquiries won / lost and open enquiry follow-ups.
- [x] Quotations — done 2026-11-21: per-branch numbering `BAM/Q/26-27/0001`, versions (revising supersedes the earlier one; only drafts edit in place), lines from the branch price list (packages with sessions, services) or custom, per-line discount %, valid-till, printable page (Print → PDF), shared / accepted / declined, enquiry moves to quoted / negotiation / won; "Convert to invoice" prefills `/billing/new?quote=` (GST from the catalogue, discount caps still enforced) and marks the quotation invoiced. Email sending waits for Resend.
- [x] Follow-ups/tasks dashboards — done 2026-11-22: `/followups` (sidebar "Follow-ups") lists everything to chase for the next 3 days with overdue flags and an "Only mine" filter: enquiry follow-ups, tasks due / overdue (delegated work, follow-up calls), review visits the doctor or treatment record asked for with nothing booked, package sessions past their planned date with no appointment. Dashboard tiles link to it.
- [x] Feedback + review prompts + alerts — done 2026-11-22 (migration 052): per-branch Google review link + minimum score (Quality → Feedback, settings access); after a high score the appointment page shows "Open review page / Copy link / I asked for a review" (logged); low scores still alert the Center Head; feedback analytics by doctor, service and month, plus "reviews asked". Sending the link by email waits for Resend.
- [x] Commissions + payouts + targets — done 2026-11-22 (migration 052, persona-tested): `/commissions` ("Incentives", everyone sees their own). Rules (Draft → Active → Inactive → Archived): earned on service / package / product sale (salesperson) or service performed (line's performed-by) / package session performed (treatment record); % of net or gross, or fixed per unit / session; optional month-to-date tiers; date window; scope by branch, items, roles, people. Entries accrue automatically on invoice lines and session records; a voided invoice cancels unpaid entries and adds negative entries for paid ones. Payouts (accounts, `commissions.approve`) pay what is payable — sales once the invoice is fully paid. "Apply rules to past invoices" re-runs a period without double counting. Monthly targets (sales / performed) with achievement bars. Incentive Control master switch in Settings. Credit notes don't yet reduce commission (void does).
- [x] Full report library + role dashboards — done 2026-11-22: `/reports/library` with 40 reports (appointments 7, revenue 11, patients 5, clinical 4, enquiries 3, stock 6, staff 2, feedback 1, cross-branch 1 for super admin), each with presets / custom dates, totals and Excel-ready CSV (needs an export permission); every query smoke-run against the database. Dashboard is role-aware: billed / collected / pending today and this month (billing roles), my appointments, tasks, enquiries, follow-ups, package sessions to book, stock alerts, incentives; provider load today for managers; branch comparison for super admin on "All branches".
- [ ] M6 exit checks — database parts verified (quotation → invoice carries lines and discounts; commission fixtures: 10% net, fixed ₹500 / unit, tiered 5→8%, draft ignored, payout only after payment, void reversal); browser click-through with real staff logins still to do

### M7 — Portal & Shop
- [x] Portal shell + OTP login (2026-11-18)
- [x] Portal family / dependents — done 2026-11-22 (migration 053, persona-tested): reception links family on the patient profile (Overview → Family: patient number or mobile, relation, "can open and book for them"); a guardian switches profile in the portal header and every portal page / RLS follows the chosen person (`app.patient_id()` = active profile, `app.portal_self_id()` = who signed in); others can't be opened. Patients ask to add family through "Ask the clinic" (front-desk task).
- [x] Booking + advance payment — done 2026-11-22: `/p/book` clinic → service (services marked "Patients can book this online"; consultation by default) → doctor or anyone available → 14-day slot picker → booked as "scheduled" (source portal; front desk sees the website/portal booking notification). Max 3 upcoming online bookings. Optional advance (Settings → Patient portal) via Razorpay link: paid into the wallet and the booking turns "confirmed" (inert until Razorpay keys).
- [x] My appointments/treatments/invoices/wallet — done 2026-11-22: bottom-nav portal (Home, Book, Visits, Shop, Me). Home = next visit, dues, rate-your-last-visit, packages, latest updates. Visits = upcoming (reschedule / cancel within the notice hours) and history (rate a visit → high score shows the branch's Google review link). Treatments = package progress session by session, prescriptions (print), consent forms signed. Bills = outstanding, wallet, bills with "Pay online", payments, wallet history. Me = profile (changes via reception), family, requests, sign out.
- [x] Self-reschedule tokenized links — done 2026-11-22: staff "Patient self-reschedule link" on an upcoming appointment → `/r/<token>` (no sign-in, hashed token, valid until the visit) to move or cancel within the notice hours. Ready for reminder emails once Resend is connected.
- [x] Shop: catalog→cart→promo→checkout→orders — done 2026-11-22 (migrations 054–055, persona-tested): Pharmacy → Online shop publishes products (name, category, description, photo, order; price and stock from the product) and promo codes (% or ₹, minimum, cap, dates, total / per-patient limits). Portal shop: categories, search, favourites, product page with stock per clinic, notify-me (alert on restock), cart, promo, pickup clinic, pay online (Razorpay link → wallet, order "paid") or at pickup. Pharmacy → Online orders: mark ready (patient notified), cancel with reason, "Bill & hand over" opens the invoice prefilled (promo spread over the lines) and marks the order collected; stock leaves FEFO on the invoice.
- [x] Notifications + feedback + PWA — done 2026-11-22: patient notifications (bell + page) for bookings / confirmations / moves / cancellations, visit completed (rate it), new bills, prescriptions shared, advance received, order paid / ready / cancelled, back in stock. Portal feedback form. Installable PWA (manifest, icons, service worker with offline page; personal pages are never cached).
- [x] Patient self sign-up, health details, portal consent signing, QR poster — done 2026-11-23
- [x] Madhaav Aesthetic branding on the portal and patient documents; EMI (Savein) payments with instalment tracking and reminders — done 2026-11-23
- [ ] M7 exit checks — database and query checks done; real-phone install / Lighthouse PWA and Razorpay test-mode payments wait for keys and the browser click-through

### M8 — Hardening & rollout
- [~] Load test + fixes — 2026-11-22: `scripts/load/load-test.mjs` (read-only, modest volume): 400 requests at concurrency 50 against production, 0 errors, p50 ≈ 200 ms / p95 ≈ 1 s (login pages; the availability API answered 401 because the local `WEBSITE_API_KEY` differs from the Worker's — to be aligned). 100 two-week slot searches at concurrency 20 directly against the database: p50 1.2 s / p95 3.4 s from a laptop. The 200-concurrent-staff test needs real logins and imported data: run it during the pilot preparation.
- [x] Security pass + RLS audit script — done 2026-11-22: `scripts/security-audit.sql` + `docs/SECURITY.md` (all checks clean; trigger functions revoked from anon in migration 056); security headers in `proxy.ts`; `pnpm audit --prod` clean (vite / fflate pinned via overrides); pen-test checklist.
- [~] Data migration + validation sign-off — importer ready 2026-11-22: `python scripts/import/client_form.py <form.xlsx>` checks every sheet of the clinic information form and writes an HTML report for the clinic's sign-off; `--commit` creates / updates only valid rows and is safe to re-run (staff without logins, machines, training, emergency numbers, waste agency, service GST / SAC / protocols, consent drafts, per-job discount limits — now enforced on invoices —, products, vendors, opening stock, purchase approvers, old patients, checklist and audit changes, SOP approvals, leave rules). Waiting for the filled form.
- [x] DPDP export/erasure flows — done 2026-11-22 (migration 057, persona-tested): patient portal Me → My data (JSON download, correction / deletion request); staff "Export data" on the patient profile; Settings → Data requests (super admin) to acknowledge / complete / decline / erase; erasure anonymises identity and keeps bills, payments, clinical records and consents for legal retention; super admins are alerted on every request.
- [x] Training materials — done 2026-11-22: role guides in `config/help.ts`, shown in the app (Help, ? in the top bar, own role first) and printed as `business/training/MAYUR_Staff_Guide.pdf` (12 pages) by `business/training/source/build.mjs`.
- [ ] Pilot branch live → all branches live — runbook in `docs/GO_LIVE.md` (Razorpay secrets + webhook, Resend, domain, import, logins, training, click-through test, backups)
