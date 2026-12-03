# MAYUR — Product Requirements Document (PRD)

**Product:** MAYUR — Madhaav Aesthetic & Hair Youth Unified Record System
**Client:** Madhaav Aesthetic Clinic (multi-branch)
**Version:** 1.1 · 16 Nov 2025
**Status:** Draft for review
**Changelog:** v1.1 — verified full parity against Cliniceo product-page feature list; added explicit invoice fields (revenue source, salesperson) in §6.10 and pre-saved surgery templates in §6.7. Companion build guide: `IMPLEMENTATION.md`.

---

## 1. Executive Summary

MAYUR is a multi-branch Aesthetic & Dermatology Clinic Management System for Madhaav Aesthetic Clinic. It is a functional and UX clone of **Cliniceo** (cliniceo.app), enriched with workflows from **TrueAtoms** (trueatoms.com), patient-facing capabilities modeled on the TA-Klinik-Aesthetic mobile app, and operational depth borrowed from open-source hospital EMR systems (Danphe EMR).

It covers the full clinic lifecycle: lead/enquiry → consultation → counselling & quotation → treatment packages → session scheduling → clinical records & photos → GST billing & payments → pharmacy/consumables → follow-ups & feedback → analytics — across multiple branches with centralized control.

**Stack (fixed by client decision):**

| Layer | Choice |
|---|---|
| Frontend + API | Next.js (App Router, TypeScript) |
| Hosting | Cloudflare (Workers via OpenNext/vinext adapter; R2 for media) |
| Database / Auth / Storage / Realtime | Supabase (Postgres + RLS) |
| OTP (SMS) | 2Factor.in (was Message Central until 2026-12-01) — **SMS is used only for OTP**; no WhatsApp, no SMS notifications (client decisions, 2026-11-18) |
| Payments | Razorpay (checkout, payment links, webhooks) |
| Transactional email | Resend |

---

## 2. Goals & Non-Goals

### 2.1 Goals
1. Replace paper/WhatsApp/Excel operations at Madhaav with one system across all branches.
2. Feature-parity with Cliniceo's 12 product modules and TrueAtoms' 7 module groups (detailed in §6).
3. Reduce no-shows via automated email and in-app reminders.
4. Give doctors fast clinical documentation: Rx templates, consultation forms, annotated photos, drawing tool.
5. Give management real-time multi-branch revenue, stock, and staff-performance visibility (30+ reports).
6. GST-compliant invoicing with split/part payments, wallets, credit notes.
7. Patient self-service: booking, rescheduling, product purchase, history, payments (web/PWA).
8. DPDP Act (India) aligned data handling; versioned consent; photo privacy tooling.

### 2.2 Non-Goals (v1)
- Native iOS/Android apps (PWA instead; native wrapper in a later phase).
- Insurance/TPA claims, IPD/ward management, lab-machine interfacing (hospital-EMR scope).
- Accounting ledger/Tally replacement (we export to Excel/CSV; Tally integration later).
- Telemedicine video consults (phase 2+).

---

## 3. Reference Research Summary

### 3.1 Cliniceo (primary clone target) — product modules
1. **Appointment Scheduler** — resource calendar (doctors, therapists, rooms, equipment), multi-appointment per patient per day in one view, tentative slots for enquiry patients, color-coded statuses (Scheduled, Confirmed, Check-in, Engaged, Check-out, No-show) and types (Consultation/Counselling/Procedure), list + calendar views, one-click status filters, automated reminders.
2. **Procedures & Package Tracking** — custom + pre-crafted packages, central control with max-discount caps, session-by-session tracking, service swap on discontinue, dynamic billing limiting GST liability to amount actually received.
3. **Before/After Picture Library** — side-by-side comparison, edit/adjust, clinic watermark, identity-hiding (eye-bar/blur), photos tied to procedure sessions, searchable filters (consultation/marketing/conference use).
4. **Consumables & Pharmacy Stock** — vendors (GST details), purchase orders, low-stock reorder alerts, Rx vs OTC and resale vs internal-use flags, prescription fulfilment from Pharmacy tab, internal orders to issue consumables to staff.
5. **GST Invoicing & Payments** — invoices, transactions, credit notes, collections; retainer & credit invoice types; split/partial payments; outstanding tracking; printable invoices (never sent as PDFs by SMS/WhatsApp); restricted accountant role; daily payment dashboard; Excel export with product-level detail.
6. **Reports & Analytics** — 30+ CSV-exportable reports: appointments (new vs existing), follow-up insights, revenue by stream/payment-mode/salesperson, procedure trends, demographics, feedback analytics, incentive target-vs-achievement, day-end report by role.
7. **Digital Patient Records** — unified view: history, clinical data, payments, procedures, images, consent forms, intake forms, prescriptions, lab reports, packages, treatment plans, annotated live images; downloadable patient summary.
8. **Automated Reminders/Feedback/Follow-ups** — email and in-app (no SMS/WhatsApp), customizable triggers (treatment, consultation, dues).
9. **Counselling Tool (Quotations)** — doctor forwards recommended procedures to counsellor; multiple editable quotations per package; enquiry tracking; follow-up/observation logging; task delegation.
10. **Customizable Procedural SOPs** — digital registration/intake forms, waiting-area education content, standardized consultation templates, auto-generated consent + record forms from photo library, pre/post-care instructions (print, portal or email), Google review prompts, payment-due notices at check-in, periodic business insights.
11. **Data Security** — encryption at rest/in transit, RBAC, audits.
12. **Consultation Forms & Rx Templates** — dermatology: AI-assisted Rx templates from saved history, reusable templates juniors can apply; cosmetic surgery: pre-saved surgery templates + pen-like digital drawing tool.

**Cliniceo UI observed (screenshots):** dark-teal icon sidebar; white top bar with business switcher + branch switcher + user menu; resource-row calendar (providers as rows, hours as columns) with pastel appointment cards (yellow = consultation, pink = procedure) carrying patient name, service, status, time; status legend + filter chips pinned at bottom; teal primary buttons ("Book Session"); treatment-plan builder with left stepper (patient card → Quick planning → Treatment summary → Recommended procedures → Add procedure), annotated face photo, per-procedure parameter forms (type, concentration, body-area chips), cost summary.

### 3.2 TrueAtoms (workflow depth + India specifics)
- **Bookings & Packages:** day/week/month calendar; packages with per-session service lists and **gap days**; room eligibility + availability; session completion records **body areas completed**; optional **patient sign-off completion code**; moving one package appointment auto-shifts the rest (completed sessions untouched); client self-rescheduling; drafts & reserved bookings; past-dated bookings need approval; manual slot entry.
- **7-step booking wizard:** Business → Branch → Customer (search/create) → Services & Packages → Schedule (date with OFF/FULL markers, room, slot, notes) → Payment (discount %/₹, GST inclusive/exclusive with CGST/SGST split, multiple payment methods each with amount/txn-id/remarks, cannot exceed balance) → Confirm (invoice auto-opens, email confirmation sent).
- **Statuses:** Draft, Pending, Confirmed, Completed, Not-completed, Missed, Deleted, Past-dated, Just-booked; Payment: Pending/Partial/Paid.
- **Patients & messaging:** patient files, photo consent enforcement at upload, versioned consent documents (published/archived, multilingual), message settings per event, notification history with delivery statuses.
- **Billing:** GST bills/receipts, advances & part-payments, **customer wallet** (opening credit, top-ups, pay-by-wallet, transaction ledger, import/export), product sales & prescription fulfilment, reusable Rx templates, quotations.
- **Stock:** items with batch + expiry, low-stock & expiry alerts per branch or global, purchase orders + GRN receiving, **inter-branch transfers with in-transit quantities**, consumption **recipes** (saved product lists per treatment) deducting batch stock at session completion, write-offs, reorder suggestions.
- **Staff & Commissions:** per-staff login (password or OTP), role + home branch; commission profiles: percentage/fixed, base = gross/net/profit, source = service sale / package sale / product sale / service performance / package performance, optional tiers, effective dates, scoping by services/branches/staff, draft→active→archived lifecycle; payout recording.
- **Branches & Reports:** branch = address, timezone, rooms, hours, per-branch service prices; multiple businesses/brands; financial summary separating **Billed / Collected / Pending**; cross-branch reports; CSV export.
- **Roles:** Org Admin (everything), Manager (own branch: bookings/customers/payments/stock/branch reports), Staff (front-desk + treatment work), Sales (customers, bookings, sales).

**TrueAtoms UI observed (screenshots):** light minimal aesthetic; slim icon-only left rail; sage-teal accent; segmented Day/Week/Month control; business + branch dropdown filters; status filter chips (All, Missed-red, Completed-green, Pending-orange, Confirmed-blue); booking wizard with right-side vertical progress stepper (Done/Current badges) and sticky payment summary; tinted KPI cards (green=paid, red=pending, purple=packages) with donut charts; rounded cards, generous whitespace.

### 3.3 TA-Klinik-Aesthetic mobile app (patient-side feature source)
Patient app (Flutter, Laravel API) features to port into the MAYUR patient portal: register/login, forgot/reset password, profile; **product catalog with categories, cart, checkout, online payment (Midtrans → we use Razorpay), purchase history**; promos/vouchers; doctor directory + schedules; consultation booking; treatment booking with beautician/doctor assignment; treatment history; **feedback on consultations and treatments**; favorites (doctors, products, treatments); push/in-app notifications; compensation/vouchers granted to users.

### 3.4 Danphe Hospital EMR (functional patterns)
Borrowed patterns: patient master with unique MRN-style patient codes; billing/accounting separation; pharmacy with GRN/stock ledger; role-based module access; audit trails; day-end cash reconciliation.

---

## 4. Users, Personas & Roles

| Role | Description | Scope |
|---|---|---|
| **Super Admin (Owner)** | Madhaav directors. Everything: branches, pricing, discount caps, subscriptions, all reports, settings. | All branches |
| **Center Head (Branch Manager)** | Runs one branch: scheduling, billing, stock, branch staff, branch reports, SOP compliance (checklists, closure, complaints, incidents, audits, approvals). Creates and manages users of every role below her (incl. Admin / HR, Accountant) for her center; removes / suspends / reinstates them with a signed letter emailed to the person; sees her center's payroll (view only) and her center staff's activity log (client decision 2026-12-03). | Home branch |
| **Doctor / Dermatologist** | Consultations, Rx, treatment plans, clinical notes, photos, own calendar. | Assigned branches |
| **Therapist / Beautician** | Executes procedure sessions, records body areas + consumption, session photos. | Home branch |
| **Receptionist (Front Office)** | Enquiries, booking, registration incl. medical history, check-in/out, billing and payment collection, follow-ups, feedback, complaint registration. | Home branch |
| **Technician** | Equipment readiness and daily checklists, authorised procedures, treatment records, sterilisation and biomedical-waste registers. | Home branch |
| **Counsellor / Sales** | Enquiry pipeline, quotations, follow-ups, package closures. | Home branch |
| **Pharmacist / Store Keeper** | Pharmacy sales, Rx fulfilment, stock, POs, GRN, transfers. | Home branch |
| **Accountant** | Billing, collections, receipts, daily reconciliation, inventory and purchase records, GST reports and exports. No clinical data. | Assigned branches |
| **Admin / HR** | Attendance, leave, shift changes, training register, SOP acknowledgements, joining/exit, manpower reports. No clinical or financial data. | Own branches only (client decision 2026-12-03) |
| **Patient** | Portal: book, reschedule, pay, view Rx/invoices/photos (where shared), shop products. | Self |

Role duties follow the client SOP manuals (§6.17). Permissions are a configurable matrix (module × action: view/create/edit/delete/approve/export) seeded with the defaults above. Every role assignment carries: role + home branch + optional additional branches.

---

## 5. Information Architecture & Navigation

**Admin web app** (desktop-first, tablet-friendly):

- Fixed left sidebar (icon + label, collapsible to icons — Cliniceo dark-teal style):
  Dashboard · Appointments · Patients · Enquiries & Quotations (AIQ) · Treatment Plans · Photos · Billing · Pharmacy & Stock · Services & Packages · Staff & Commissions · Messages · Reports · Settings
- Top bar: global patient search (name/phone/ID), **business switcher**, **branch switcher**, notification bell, help, user menu.
- Branch switcher filters every module; Super Admin gets an "All branches" option on list/report screens.
- Activity log (client request 2026-12-03): every change made in MAYUR is logged; each person sees their own activity, the Center Head also sees all staff of her center, the Super Admin sees every change, filterable by center, person, area and date. Entries can't be edited or deleted.
- Staff exit (client request 2026-12-03): Super Admin and Center Head record a staff member as resigned, left, suspended or terminated (effective date, reason, remarks, typed e-signature). The login is blocked at once, open tasks go back to the team, management is notified, and a signed letter (remarks, return of property, settlement, relieving letter, confidentiality) is emailed to the person. A suspension can be lifted (reinstated) the same way.

**Patient portal** (mobile-first PWA at `book.{domain}` or `/portal`): Home · Book · My Appointments · My Treatments · Shop · Cart/Orders · Offers · Profile/Family · Notifications.

---

## 6. Functional Requirements (by module)

Priority: **P0** = launch-blocking, **P1** = fast-follow, **P2** = later phase.

### 6.1 Authentication & Access (P0)
- Staff login: email+password or **phone OTP via Message Central**; optional 2FA for admins.
- Patient login: phone OTP (Message Central Verify); email optional.
- Session management via Supabase Auth (custom OTP flow through Edge/Route handlers); device/session list; force logout.
- RBAC enforced in Postgres **RLS policies** (branch_id + role claims in JWT) and in the UI.
- Full audit log: who, what, when, before/after values for sensitive entities (payments, discounts, clinical records, deletions).

### 6.2 Organization & Branch Management (P0)
- Businesses (brands) → Branches. Branch: name, code, address, GSTIN, timezone, contact, logo, invoice series prefix, working hours per weekday, holidays/days-off, rooms (with space types: consult room, laser room, OT, etc.), equipment units.
- Per-branch service & package pricing; per-branch tax settings.
- Branch open/closed days drive OFF markers in booking; capacity rules: max appointments/day, slot length, buffer time, no-overlap toggles per resource.

### 6.3 Patient Records / EMR-lite (P0)
- Patient master: auto patient code (e.g. `MAY-AHM-00321`), name, phone (unique), email, gender, DOB/age, profession, address, source/referral, tags, assigned doctor, family links, emergency contact.
- Duplicate detection on phone; merge tool (P1).
- **Unified patient profile (Cliniceo §7):** tabs for Overview, Appointments, Clinical (consultations, diagnoses, allergies, vitals), Prescriptions, Treatment Plans & Packages (session progress), Photos, Documents (lab reports, uploads), Forms & Consents, Billing (invoices, payments, wallet, outstanding), Messages log, Feedback, Notes & Tasks.
- Digital **registration/intake forms** (builder with field types, required flags, per-service assignment); fill on tablet at reception or via portal link before visit.
- Downloadable/printable patient summary PDF.
- Import/export patients via CSV template with row-level validation preview (TrueAtoms-style).
- Deactivate (soft) vs delete (admin-only, audited); DPDP data-export and erasure request handling.

### 6.4 Appointments & Scheduling (P0)
- **Views:** resource calendar (rows = doctors/therapists/rooms/equipment, Cliniceo style), day/week/month grid (TrueAtoms style), and list view. One-click switch.
- **Multi-resource booking:** one appointment can hold doctor + therapist + room + equipment simultaneously; conflicts validated per resource; controlled overlap allowed where configured.
- Same-day multiple appointments for one patient visible in a single strip.
- **Appointment types:** Consultation, Counselling, Procedure/Session, Follow-up, Tentative (enquiry hold).
- **Statuses & color legend (both sources merged):** Draft, Tentative, Scheduled, Confirmed, Checked-in, Engaged (in-chair), Checked-out/Completed, No-show/Missed, Cancelled, Deleted, Past-dated (needs approval). Payment status chips: Pending/Partial/Paid. Legend pinned at calendar footer with one-click filtering.
- **Booking wizard (7 steps, TrueAtoms flow):** Branch → Patient (search/create inline) → Services/Packages → Schedule (date picker with OFF/FULL, room, slot, provider, notes; pencil-edit summary) → Payment (discount, GST, multi-method capture) → Review → Confirm (invoice opens, email confirmation fires). Save-as-draft at any step; manual slot entry override (permission-gated).
- Check-in flow: mark arrival, show **payment-due notice** if outstanding, queue/waiting status.
- Reschedule: drag-and-drop on calendar + modal flow; package-aware (see 6.5). Cancellation with reason codes; no-show auto-marking after grace period (cron).
- Reminders: T-24h and T-2h (configurable) via email and in-app/portal; confirm/reschedule links.
- **Patient self-rescheduling** via tokenized link: choose new date within rules; future package sessions auto-shift; completed sessions untouched (P1).

### 6.5 Services, Packages & Body Areas (P0)
- Service catalog: name, category, SAC code, duration, eligible rooms/equipment, required staff type, per-branch price, GST %, active flag; import/export.
- **Body-part master** (hierarchical: Face → Forehead/Cheeks/Nose…; Body → …) used in treatment plans, session completion, photos.
- **Packages:** name, code, category, total sessions, validity days, GST %, per-branch price, eligible rooms; **session plan** — each session has name, gap days from previous, services included; status Active/Inactive.
- Pre-crafted centrally managed packages (seasonal/indication/bestseller) with **max-discount cap** enforcement (Cliniceo) — staff cannot exceed cap without admin override approval.
- **Package instance (sold to patient):** price, payment terms, sessions auto-scheduled by gap days, per-session status, per-session **body areas completed**, swap-service on discontinuation (remaining value re-allocated, audited), pause/extend validity, transfer between branches (admin).
- **Session completion:** therapist marks body areas done, records consumption (6.9), optionally requires **patient sign-off code** (OTP to patient) to confirm the session happened.

### 6.6 Counselling, Enquiries & Quotations — "AIQ" (P0)
- Enquiry/lead pipeline: source (walk-in, call, WhatsApp, Instagram, website, referral), interest, status (New → Contacted → Consulted → Quoted → Negotiation → Won/Lost with reason), assigned counsellor, next follow-up date.
- Doctor → counsellor handoff: from a consultation, doctor selects recommended procedures and forwards to a counsellor (task created).
- **Quotation builder:** multiple editable quotations per enquiry/package; line items (procedures, sessions, products), discounts within cap, validity date; print / download PDF or email; convert quotation → package + booking in one click.
- Follow-up & observation log; task delegation to teammates with due dates; overdue follow-up dashboard.

### 6.7 Clinical: Consultations, Rx, Treatment Plans (P0)
- **Consultation templates** per specialty (builder): complaints, history, examination, diagnosis (searchable), advice; vitals; allergy flags.
- **Rx templates:** reusable prescription templates (drug, strength, dose, frequency, duration, instructions); searchable drug master linked to pharmacy products; template application by junior doctors using minimal identifiers (Cliniceo); print/PDF with branch letterhead + doctor signature; print or show in the patient portal; **AI-assist (P2):** suggest Rx template from patient's saved history.
- **Treatment plan builder (Cliniceo UI):** stepper — patient → quick planning → recommended procedures → per-procedure parameters (e.g. peel type, concentration, body-area chips) → cost summary → save; renders annotated photo alongside.
- **Pre-saved surgery templates (cosmetic surgery):** structured surgery-planning templates (e.g. implant/procedure process steps) applied during consultation, paired with the drawing tool for marking and expectation-setting.
- **Photo annotation / drawing tool:** draw on patient photos or body diagrams with pen-like strokes, arrows, text, injection-point markers (cosmetic-surgery marking, Cliniceo §12); saved as layers over original.
- Lab report uploads (PDF/image) with type tags (P1).

### 6.8 Before/After Photo Library (P0)
- Capture/upload tied to patient + procedure + session + body area + angle tag (front/left/right/45°).
- **Consent gate:** upload blocked unless patient has accepted the *current published* photo-consent version (TrueAtoms rule).
- Side-by-side before/after comparison viewer with slider; export composite with **clinic watermark**.
- **Identity-hiding tool:** eye-bar/blur region; one-click anonymized export for marketing/conferences.
- Basic editing: crop, rotate, brightness/contrast.
- Search/filter by patient, procedure, body area, date, usage tag (consultation/marketing/conference).
- Storage: Supabase Storage or Cloudflare R2 (originals private; signed URLs; thumbnails via Cloudflare Images/resizing).

### 6.9 Pharmacy, Consumables & Inventory (P0)
- Product master: name, SKU/barcode, category, type (**Rx / OTC**), purpose (**resale / internal consumable**), unit + pack conversions, HSN, GST %, MRP, selling price, cost, reorder level per branch, batch-tracking toggle.
- **Vendors:** GSTIN, contacts, products supplied, price history.
- **Purchase orders:** draft → sent → partially received → closed; "order again" shortcut; reorder suggestions from consumption velocity (P1).
- **GRN (receive stock):** against PO or direct; records batch no, expiry, qty, cost; updates branch stock ledger.
- **Stock ledger** per branch per batch: every movement (purchase, sale, consumption, transfer out/in, write-off, adjustment) with actor + reference.
- **Low-stock & expiry alerts:** per branch or global; dashboard widget + email digest to store keeper.
- **Inter-branch transfers:** request → dispatch (in-transit qty) → receive; discrepancies logged.
- **Pharmacy POS:** sell products directly or **fulfil a prescription** from the Pharmacy tab without paper (Cliniceo); invoice integrates with billing; FEFO batch suggestion.
- **Internal orders:** issue consumables to staff/rooms; track usage by staff member.
- **Consumption recipes:** saved product+qty lists per treatment; at session completion, prefill recipe → adjust used qty → deduct batch stock; "skip consumption" allowed with permission; create-template tickbox saves new recipes.
- Stock take / write-offs with reasons (expiry, damage); variance report.

### 6.10 Billing, GST & Payments (P0)
- **Invoice types:** Tax Invoice (services/packages/products/consultations), Retainer/Advance, Credit Note; per-branch numbering series (e.g. `MAY/AHM/25-26/0001`).
- Invoice header fields include **revenue source** and **salesperson** (mandatory, Cliniceo parity) — these drive the sales-breakdown and incentive reports.
- Line items: item, qty, rate, discount (%/₹, cap-checked), **GST inclusive/exclusive**, taxable/non-taxable flag; auto CGST/SGST (intra-state) vs IGST; SAC/HSN on lines.
- **Payments:** methods Cash, Card, UPI, Bank/NEFT, Wallet, Razorpay-online, Other; **split payments** (multiple methods per invoice, each with amount + txn ref + remarks); amount cannot exceed balance; part-payments over time with outstanding tracking; payment status Pending/Partial/Paid.
- **Package dynamic billing (Cliniceo):** recognize GST liability only on amounts actually received against a package; per-session revenue recognition report.
- **Customer wallet:** create with opening credit (records how money was received), top-up, pay-by-wallet at checkout, full transaction ledger with filters, import/export balances; refund-to-wallet.
- **Razorpay:** embedded checkout in portal; **payment links** for dues/advances (copied by staff, or paid by the patient from the portal); webhooks reconcile automatically; refunds initiated from invoice (audited, permission-gated).
- Credit notes against invoices with reasons; adjust against future invoices or wallet.
- Invoice PDF (branch letterhead, GST summary, QR for UPI) → print / download / email (Resend). Invoices and other PDFs are **never sent by SMS or WhatsApp** (client decision, 2026-11-18).
- **Daily payment dashboard** + **day-end report**: collections by payment mode, by user/role, by patient; cash-drawer reconciliation and day-close lock (edits after close need admin + audit).
- Restricted **accountant view**: invoices, GST reports (GSTR-1-friendly export), collections; Excel/CSV export with product-level detail.

### 6.11 Staff, Commissions & Payouts (P0 staff / P1 commissions)
- Staff profiles: role, home branch, additional branches, specialization, registration no., photo, working hours, leave/off days (blocks calendar).
- **Commission profiles (TrueAtoms model):** type %/fixed; base gross/net/profit; source: service sale, package sale, product sale, service performance, package performance; optional tier configuration; effective from/to; scoped to services/branches/staff; lifecycle Draft → Active → Inactive → Archived; Incentive Control master toggle.
- Attribution: booked-by vs performed-by captured on every line; profile defines which earns.
- **Payouts:** accrued commission ledger per staff; period statements; record payout; incentive **target vs achievement** report (Cliniceo).

### 6.12 Messaging & Automation Engine (P0)
- **Channels:** Email (Resend) and in-app/portal. **SMS only for OTP; no SMS notifications and no WhatsApp** (client decisions, 2026-11-18). Per-event configuration.
- **Template manager:** email templates with variables ({{name}}, {{date}}, {{branch}}, {{amount}}, links); multilingual (English/Hindi/Gujarati).
- **Automated events (SOP engine, Cliniceo §10):** booking confirmed, reminder T-24h/T-2h, reschedule/cancel notices, **pre-care instructions** (per service, X days before), **post-care instructions** (after completion), payment received receipt, payment-due reminder, package session due, follow-up nudges, birthday/anniversary greetings, **feedback request + Google review prompt** after visit, no-show win-back, periodic business-insights digest to owners.
- **Message history:** every message with status (queued → sent → delivered → read → failed), channel, cost; resend action; "Sent" means handed to provider (TrueAtoms semantics).
- Manual send: ad-hoc message/document to a patient from their profile; bulk campaigns to filtered segments (P1, with DND/opt-out handling).
- Scheduler: Cloudflare Cron Triggers / Supabase pg_cron drive queued sends and status polling.

### 6.13 Feedback & Reputation (P1)
- Post-visit feedback forms (per consultation and per treatment — mobile-app parity): star rating + comments; internal-only low-score alerts to manager; high scores trigger Google review link.
- Feedback analytics: by doctor, service, branch, trend.

### 6.14 Reports & Analytics (P0 core set, P1 full 30+)
- **Dashboard (role-aware):** today's appointments by status, revenue today/MTD (Billed/Collected/Pending — TrueAtoms triplet), new vs returning patients, upcoming package sessions, low-stock alerts, pending follow-ups, staff utilization.
- **Report library (filter: date range, branch(es), export CSV/Excel):**
  - *Appointments:* daily list, status funnel, no-show %, new vs existing, source analysis, doctor utilization, room utilization.
  - *Revenue:* by stream (consultation/procedure/package/product), by payment mode, by branch, by salesperson/doctor, discounts given, outstanding/dues aging, GST summary (rate-wise), credit notes, wallet liability, package revenue recognition.
  - *Patients:* demographics (gender/age/profession), acquisition source, retention/repeat rate, LTV (P2), birthdays.
  - *Clinical/Procedures:* procedure trends by category, sessions completed, packages active/expiring, conversion consultation→procedure.
  - *Enquiries:* pipeline conversion, counsellor performance, lost reasons.
  - *Stock:* valuation, movement, consumption by treatment/staff, expiry list, transfer register, vendor purchase register.
  - *Staff:* incentive target vs achievement, commissions accrued/paid, day-end by role.
  - *Feedback:* NPS/ratings trends.
- Cross-branch comparison views for Super Admin.

### 6.15 Patient Portal & Shop (P0 portal basics, P1 shop)
- **Reception-issued patient access (P0):** when the receptionist registers a patient, the system generates their **unique patient number** (e.g. `MAY-AHM-00321`) and reception hands the patient their number and the portal link (printed / shown on screen; no welcome SMS). **Self sign-up (client request 2026-11-23):** a new patient (e.g. a walk-in scanning the reception QR poster, `/p/join?branch=<code>`) verifies their mobile by SMS code, fills name, gender, date of birth, clinic, optional email/address, the full medical-history declaration (conditions / allergies / medicines, each written or "None"; pregnancy for women) and accepts the privacy notice; the record is created at once (tag "Registered online"), they are signed in and land on booking. Reception and the branch manager get a notification to review the self-declared history before the first visit. A number that already belongs to a patient is simply signed in (no enumeration). Portal identity *is* the clinic record. The patient logs in with their **registered mobile number + OTP** (patient number accepted as an alternate lookup); first successful OTP login links the portal account to the existing patient record (match on registered phone). Phone changes are reception/admin-only (audited) to prevent account takeover.
- **My Record — full self-view (P0):** the logged-in patient sees their complete record, read-only: all **bills/invoices with payment status and outstanding balance** (downloadable PDFs), payment history and wallet ledger, **all procedures and sessions done** (dates, services, body areas, package progress), prescriptions (PDF), **lab reports and uploaded documents**, consent forms they signed, upcoming appointments, and post-care instructions. Clinic controls visibility: photos and sensitive clinical notes are hidden by default and shown only where staff mark them **patient-visible** (per-item toggle).
- OTP login (Message Central); profile + family members.
- View doctors & schedules; book consultation/treatment (branch → service → provider → slot); pay advance via Razorpay; reschedule/cancel within policy; appointment list + history.
- My treatments: package progress (sessions done/remaining), upcoming sessions, post-care instructions, prescriptions (PDF), invoices & payments, wallet balance.
- **Shop (mobile-app parity):** product catalog with categories & search, product detail, favorites, cart, checkout with Razorpay, order history, promos/voucher codes, notify-me; fulfilment = pickup at branch (courier P2).
- Notifications center (in-app); feedback prompts.
- PWA: installable, offline shell, push (web-push) P1.

### 6.16 Settings & Compliance (P0)
- Consent document manager: versions (draft → published → archived), multilingual bodies, per-type (photo, treatment-specific, surgery); patient acceptance captured via signature pad / OTP tap, stored with version + timestamp + actor; acceptance shown on patient record.
- Form builder (intake, consultation, feedback) with versioning.
- Discount caps, tax defaults, numbering series, reminder timings, cancellation/reschedule policy windows, no-show grace period.
- Waiting-area education content (P2): slideshow URLs per branch.
- Audit log viewer (admin): filterable by user/entity/date.
- Backups: Supabase PITR; media lifecycle rules on R2.

### 6.17 SOP Compliance — client SOP manuals v1.0 (Nov 2026) (P0)
Source: `sop/` — SOP manuals for Receptionist, Doctor, Technician, Accountant, Admin/HR and Center Head (common operations manual), all branches, version 1.0, effective November 2026. Principle: **the software walks each person through their SOP steps and will not let a step the SOP calls mandatory be skipped**. Where the SOP says "record", MAYUR is the register and replaces the paper register. Every gate names the next required step and who is responsible; never a dead end.

**Designation → role mapping**

| SOP designation | MAYUR role (`role_key`) | Core SOP responsibilities |
|---|---|---|
| Central Management / Medical Director | Super Admin (`super_admin`) | Policies, approvals, clinical protocols, pricing and discount policy, audits, MIS |
| Center Head / Clinic Manager | Center Head (`branch_manager`) | Branch operations, opening/closing sign-off, daily financial closure, complaints, incidents, staff attendance, approvals (discount, refund, purchase, leave), branch audits and reports |
| Doctor | Doctor (`doctor`) | Consultation (9-step SOP), assessment, treatment plan, procedure consent, clinical documentation, emergency response, clinical complaints |
| Technician | Technician (`technician`) | Treatment-room and equipment readiness (daily equipment checklist), authorised procedures as per protocol, treatment record, sterilisation and biomedical-waste registers, malfunction reporting |
| Therapist / Clinical Assistant | Therapist (`therapist`) | Treatment-room preparation, authorised procedures, aftercare |
| Receptionist / Patient Coordinator | Receptionist (`front_desk`) | Enquiries, appointments, registration incl. medical history, billing and payment collection, follow-ups, feedback, complaint registration |
| Counsellor | Counsellor (`counsellor`) | Treatment-plan explanation, cost explanation, packages, follow-ups |
| Accountant / Accounts team | Accountant (`accountant`) | Billing, collections, receipts, daily reconciliation, inventory and purchase records, expiry tracking, financial reports |
| Inventory In-charge | Pharmacist / Inventory in-charge (`pharmacist`) | Stock receipt and verification, FEFO issue, expiry register, weekly inventory review |
| Admin / HR | Admin / HR (`hr_admin`, new) | Attendance and leave, shift changes, training register, SOP acknowledgements, joining-to-exit, monthly manpower report |
| Housekeeping | no login | Their checklist items (cleanliness, waste) are confirmed by the Center Head or assigned staff |

**Standard patient journey** (one path in every branch): Enquiry → Booking → Registration → Doctor consultation → Treatment recommendation → Counselling & cost → Informed consent → Billing & payment → Treatment → Post-treatment instructions → Follow-up & feedback. Each appointment shows this as a stepper with the current step, who owns it and what is missing.

**Gates (cannot be skipped)**
- Registration: unique patient ID (auto), name, mobile (or guardian), gender, date of birth or age, source, and the **medical history declaration**: known conditions, allergies, current medications — each listed or explicitly marked "None" — plus pregnancy / breast-feeding for female patients. A declaration older than 12 months must be re-confirmed at the next consultation.
- Consultation (Doctor SOP 4.1): identity verified, medical history reviewed, chief concern, assessment / diagnosis, options explained, risks / benefits / limitations discussed, contraindications checked, plan and next step (treatment or follow-up) are required to save a consultation.
- Informed consent: treatment, procedure-specific and photography consent are captured only by authorised clinical professionals (doctor, therapist, technician); general / data declarations at registration by reception. A procedure cannot be recorded as done while the patient lacks the current published treatment consent or the service's procedure-specific consent.
- Treatment record (SOP 4.4, mandatory): patient and ID, procedure, date and time, professional name and designation, equipment used (when the service needs a machine), parameters per protocol, products and consumables used (or "none"), observations / patient response, aftercare instructions given, follow-up date (or a reason none is needed) — plus the preparation & infection-control confirmations (room, equipment, consumables ready; hand hygiene; PPE; area disinfected; waste disposed).
- Equipment: only staff trained and authorised for a machine are recorded as its operator; a machine reported faulty is out of service (cannot be booked or recorded) until the Center Head marks it repaired; the daily equipment checklist is due before the machine's first use of the day.
- Payments: UPI, card and bank payments need the transaction reference ("verify successful transaction"); a receipt is issued for every payment; refunds and discounts above the cap need authorised approval.
- Day close: the closing checklist and the daily financial closure (cash counted vs system, UPI/card, invoices, discounts/refunds, package sales and utilisation, pending payments, cash handed over to whom, discrepancy note) must be complete before the Center Head closes the day.

**New capabilities required by the SOPs**
1. Medical history (allergies, medications, conditions) on the patient record with review stamps; allergies on the patient header and alert bar.
2. Consultation SOP checklist; treatment-record form enforcing SOP 4.4; aftercare templates per service (printed / in the portal); follow-up prompt after every treatment.
3. Patient-journey stepper on every appointment.
4. Daily opening and closing checklists per branch (items and responsible role configurable, SOP defaults seeded), Center Head sign-off, overdue alerts.
5. Equipment register: machines per branch, daily equipment checklist (7 SOP items), usage log (from treatment records), malfunction reports (out of service), preventive maintenance and calibration schedule with due alerts, maintenance register.
6. Sterilisation register and biomedical-waste register (colour-coded categories, quantity, handover to the authorised agency).
7. Incident reports (unexpected reaction, medical emergency, equipment malfunction, infection-control breach, referral) with doctor notification and review.
8. Complaint register following the SOP workflow (register → inform manager → clinical review → investigation → resolution → patient communication → closure); clinical complaints routed to a doctor.
9. Patient feedback form after visits (moved earlier from §6.13).
10. Internal audits with corrective actions (observation → responsible person → corrective action → target date → verification → closure) and the SOP audit schedule (daily operational, daily hygiene, weekly inventory, monthly financial, quarterly branch).
11. HR: attendance check-in/out (report 10 minutes before opening, 5-minute grace, late marks), leave requests with approval (Friday–Sunday leave only as an approved emergency), shift-change requests, training register (induction, SOP, clinical, equipment, hygiene, customer service) feeding equipment authorisation, SOP acknowledgement per version (required before first use), joining and exit checklists, monthly attendance and manpower report, attendance export for salary calculation.
12. Inventory SOP: purchase approval before ordering, receipt verification (quantity, batch, expiry, packaging), expired stock segregated (not sellable) and recorded, issue and consumption recording, minimum stock levels, FEFO, weekly inventory review.
13. Finance SOP: "every service billed" check (completed services without an invoice), daily financial closure checklist, cash reconciliation report.
14. Reports: Daily Branch Performance Report (footfall, consultations, treatments, enquiries, conversions, collections, follow-ups, complaints/incidents) and Monthly MIS (revenue, service performance, conversion, consumption and stock variance, discounts/refunds/outstanding, attendance and manpower, feedback and complaints, audit actions).
15. SOP library in the app: each role reads its SOP (version shown) and acknowledges it.
16. Treatment preparation & infection control on every treatment record (Hair/Skin SOP "Preparation", SOP 5.2): room prepared, equipment ready, consumables ready, hand hygiene, PPE, area cleaned & disinfected after, waste disposed in the right container — all confirmed before the record saves.
17. Centrally approved clinical protocols ("no employee may independently modify clinical procedures or treatment protocols"): per-service protocol, parameter presets and doctor-approved aftercare, editable only by Super Admin (Medical Director); branches use them read-only. Branch price overrides and any branch-specific operational change also need Super Admin approval.
18. Preparation instructions per service (SOP 3.3 "inform patients about any preparation requirements"), shown when booking and in the confirmation (email / portal — SMS stays OTP-only).
19. Emergency readiness (SOP 5.5): per-branch emergency contact numbers and the emergency protocol one tap away; incident types also cover data breach ("report immediately") and higher-level-care referral.
20. Sterilisation register detail (SOP 5.3): instrument pack / cycle number, sterilised date, expiry; packs checked before use and optionally referenced on the treatment record; single-use items flagged never-reuse.
21. Inventory categories seeded from SOP 7.1 (medicines & clinical supplies, treatment consumables, skin & hair products, disposable items, PPE & hygiene supplies, stationery & administrative); storage instructions per product shown at receipt (SOP "store as per manufacturer instructions").
22. Stock requirement (indent) as the first step of the stock workflow: any staff raises a requirement → inventory in-charge → purchase order → Center Head approval → receipt.
23. Waiting time (SOP 6.1 "inform patients about delays"): check-in-to-start timer on the day board, delay flag, optional email/portal delay note.
24. Staff rules: reception coverage (alert when no one is marked at reception during working hours; lunch in two batches with break out/in); shift handover note at check-out; "report an issue" (damage, malfunction, shortage, operational concern) to the branch manager; suggestion box; conduct / repeated-violation log kept by the Center Head and summarised to management; repeated-late alert; morning prayer (diya) and post-lunch freshen-up as seeded checklist items.
25. Reporting structure: every employee has a reporting manager (used for leave and shift approvals and escalations).
26. SOP acknowledgement captures the SOP form's fields — employee name, designation, branch, date, signature (on screen), reporting manager — and SOP documents carry prepared / reviewed / approved by and an annual review reminder (SOP review: annually, Management).
27. Daily Branch Performance Report generated at day close and delivered to Central Management (in-app / email); Monthly Branch Audit Checklist from Central Operations.

**Standard forms & registers (SOP §15) → where they live in MAYUR**

| # | SOP form / register | Responsible | MAYUR |
|---|---|---|---|
| 1 | Patient Registration Form | Front Office | Patient registration |
| 2 | Medical History Form | Clinical | Medical history declaration on the patient record |
| 3 | Consultation Form | Doctor | Consultation (templates + SOP checklist) |
| 4 | Informed Consent Form | Clinical | Consent manager (treatment / procedure kinds) |
| 5 | Treatment Record Form | Clinical | Treatment record (SOP 4.4) |
| 6 | Photography Consent Form | Clinical | Consent manager (photo kind) + photo gate |
| 7 | Appointment Register | Front Office | Appointments calendar / list |
| 8 | Patient Feedback Form | Front Office | Feedback |
| 9 | Complaint Register | Clinic Manager | Complaints |
| 10 | Incident Report Form | Clinic Manager | Incidents |
| 11 | Opening Checklist | Clinic Manager | Daily checklists |
| 12 | Closing Checklist | Clinic Manager | Daily checklists (gates day close) |
| 13 | Inventory Register | Inventory In-charge | Stock ledger |
| 14 | Expiry Tracking Register | Inventory In-charge | Batches by expiry, expiry alerts |
| 15 | Equipment Maintenance Register | Operations | Equipment register |
| 16 | Sterilisation Register | Clinical | Sterilisation register |
| 17 | Biomedical Waste Register | Assigned Staff | Biomedical-waste register |
| 18 | Staff Attendance Register | HR / Manager | Attendance |
| 19 | Staff Training Register | HR | Training register |
| 20 | Cash Reconciliation Report | Accounts | Daily financial closure |
| 21 | Daily Branch Performance Report | Clinic Manager | Daily report |
| 22 | Monthly Branch Audit Checklist | Central Operations | Audits |

**Seeded checklist items (from the SOP tables)** — Opening: check clinic cleanliness (Housekeeping), verify staff attendance (Manager), check reception readiness (Front Office), check treatment rooms (Clinical Team), verify equipment readiness (Assigned Operator), check consumable availability (Inventory In-charge), review appointments (Front Office), check emergency supplies (Clinical Team), light the diya / morning prayer (All). Closing: complete patient documentation (Clinical Team), complete billing (Front Office), reconcile collections (Manager / Accounts), update inventory where required (Inventory In-charge), clean treatment rooms (Clinical / Housekeeping), secure patient records (Manager), switch off equipment as instructed (Assigned Operator), check electrical and safety requirements (Manager), secure medicines and products (Authorised Staff), lock the premises (Authorised Person). Midday: post-lunch clean-up and freshen-up.

**Not software (policy only, shown in the SOP library):** grooming and uniform, displaying the employee ID, food policy, footwear policy, mobile phone use, no medical assurances by non-clinical staff.

---

## 7. UX / UI Specification

### 7.1 Design language
**Authoritative spec: `DESIGN.md` (v2 blended palette)** — MAYUR peacock logo colors (structure & actions) combined with the Madhaav website system (warm foundation & accents), on the Cliniceo/TrueAtoms application chassis. Summary:
- **Layout:** deep peacock-teal `#0F4C52` collapsible icon sidebar with ember active indicator (Cliniceo chassis, justified by the logo) + white cards on warm shell canvas; 16px card radius, sand borders, generous whitespace (TrueAtoms density).
- **Blended palette:** primary action peacock blue `#1D63AC` (hover `#164E8C`); warm accent ember `#F26A21` (focus rings, active nav, highlights — never body text or statuses); info teal `#0E7490`; destructive crimson `#A61E22`; gold `#D4B106` micro-accents (ratings, VIP); text cocoa `#3A1D18`, muted clay `#8A5A4A`, canvas shell `#FBF7F3`, sunken cream `#F6EEE7`, borders sand `#E8D6C6`. Peacock blue→teal→green gradient for brand moments (auth, portal branding, PDF covers).
- **Status colors (functional, deliberately outside brand — full table in DESIGN.md §4):** Scheduled = amber, Confirmed = blue, Checked-in = violet, Engaged = teal, Completed/Check-out = green, No-show/Missed = red, Cancelled/Deleted = gray, Tentative/Draft = dashed clay outline. Appointment-type tints: consultation = pale yellow, counselling = pale cyan, procedure = pale pink, follow-up = pale violet.
- **Typography:** DM Sans (UI/data, tabular numerals for billing); Playfair Display for page titles, KPI numerals, portal heroes, PDF letterheads.
- Components: shadcn/ui + Tailwind; FullCalendar (resource-timeline + timegrid) or custom calendar; Recharts for analytics; react-konva (or fabric.js) for photo annotation; signature_pad for consents.

### 7.2 Key screen contracts
1. **Resource calendar:** provider rows × time columns; appointment cards show patient · service · status · time; bottom legend chips filter instantly; top: date nav, search, view toggle, "Book Session" primary button; branch switcher applies globally.
2. **Booking wizard:** right-rail vertical stepper with Done/Current badges + sticky payment summary (subtotal, discount, GST type, CGST/SGST, total, payments added) — exactly as TrueAtoms.
3. **Patient profile:** header card (photo, code, tags, wallet balance, outstanding badge) + tab strip; every tab lazy-loads.
4. **Treatment plan:** left stepper (patient → plan → procedures), center annotated photo, right parameter panel with body-area chips, bottom cost summary — Cliniceo layout.
5. **Financial summary:** period chips (7d/month/90d/365d/custom), tinted KPI cards (Revenue/Paid/Pending; Service vs Package split with % of total), donut of document mix — TrueAtoms layout.
6. **Photo library:** masonry grid with filters; compare mode = split slider; export dialog (watermark on/off per permission, identity-hide brush).
- All list screens: server-side pagination, column sort, saved filters, CSV export button, empty states with primary action.
- Responsive: admin usable on tablet (front desk); portal mobile-first.
- Accessibility: WCAG AA contrast, full keyboard nav on wizard + calendar.

---

## 8. Technical Architecture

### 8.1 Topology
- **Next.js App Router** monorepo: `apps/admin` (or single app with route groups `(admin)` / `(portal)`), deployed on **Cloudflare Workers** via vinext/OpenNext; static assets + media on **R2** behind Cloudflare CDN.
- **Supabase:** Postgres (primary DB), Auth (JWT with custom claims: role, branch_ids, business_id), Storage (or R2) for media, Realtime channels for live calendar updates, pg_cron + Cloudflare Cron for schedulers, Edge Functions for webhook-adjacent jobs where convenient.
- **Integrations:** Razorpay (orders, payment links, webhooks → `/api/webhooks/razorpay` with signature verification); Message Central (OTP verify only); Resend (transactional email + webhook statuses).
- Server-only service-role key usage confined to route handlers/server actions; browser uses anon key + RLS.

### 8.2 Multi-tenancy & scalability
- Single database, business_id + branch_id columns on every tenant table; **RLS policies** enforce branch scoping from JWT claims; indexes on (branch_id, date) hot paths.
- Media: originals in private bucket; on-the-fly resized variants cached at CDN.
- Target scale v1: 10 branches, 200 concurrent staff, 500k patients, 5M appointment rows — comfortably within Postgres + proper indexing; partitioning strategy documented for appointments/messages beyond that.
- Outbox pattern for messages/webhooks (table + cron drain) → retries, idempotency keys on all external calls.

### 8.3 Core data model (principal tables)
`businesses, branches, rooms, equipment, holidays, working_hours` ·
`users, staff_profiles, roles, permissions, staff_branches` ·
`patients, patient_family, patient_tags, intake_forms, form_responses, consents, consent_versions, consent_acceptances` ·
`service_categories, services, service_branch_prices, body_parts, packages, package_sessions_template` ·
`enquiries, quotations, quotation_items, follow_ups, tasks` ·
`appointments, appointment_resources, appointment_status_history, package_instances, package_instance_sessions, session_body_areas, session_signoffs` ·
`consultations, prescriptions, prescription_items, rx_templates, treatment_plans, treatment_plan_items, clinical_notes, documents` ·
`photos, photo_annotations, photo_exports` ·
`invoices, invoice_items, payments, payment_splits, credit_notes, wallets, wallet_transactions, razorpay_events, day_closures` ·
`vendors, products, product_batches, stock_ledger, purchase_orders, po_items, grns, transfers, consumption_recipes, recipe_items, consumptions, internal_orders, write_offs` ·
`commission_profiles, commission_tiers, commission_entries, payouts` ·
`message_templates, message_events_config, messages_outbox, message_logs` ·
`feedback, products_shop_orders, cart_items, promos, favorites, notifications` ·
`audit_logs, settings`

### 8.4 Security & compliance (DPDP-aligned)
- TLS everywhere; AES-256 at rest (Supabase/R2 defaults); signed, expiring media URLs.
- RLS + server-side permission checks (defense in depth); rate limiting (Cloudflare) on auth/OTP endpoints; OTP attempt caps.
- PII minimization in logs; no PHI in analytics events; audit immutability (append-only).
- Consent registry, data-export (patient summary JSON/PDF) and erasure workflow with retention rules for financial records (GST: retain invoices per statute even after erasure of marketing data).
- Backups: daily + PITR; quarterly restore drill; vulnerability scanning in CI.

---

## 9. Release Plan

| Phase | Duration (est.) | Scope |
|---|---|---|
| **M1 — Foundation** | 3–4 wks | Auth/OTP, businesses/branches/rooms/hours, staff & RBAC, patient master + import, service/package catalogs, settings skeleton, audit log |
| **M2 — Scheduling** | 3–4 wks | Booking wizard, resource + day/week/month calendars, statuses, check-in/out, reminders (email/in-app), drafts, reschedule/cancel, no-show cron |
| **M3 — Billing** | 3–4 wks | Invoices + GST engine, split/part payments, wallet, Razorpay links + webhooks, credit notes, day-end, accountant views, printable invoices |
| **M4 — Packages & Clinical** | 3–4 wks | Package instances + auto-scheduling + body areas + sign-off, consultations, Rx templates + print, treatment plans, photo library + consent gate + watermark/anonymize, annotation tool |
| **M5 — Inventory & Pharmacy** | 3 wks | Products/batches, POs/GRN, alerts, transfers, consumption recipes, pharmacy POS, internal orders |
| **M6 — Growth layer** | 3 wks | AIQ enquiries + quotations, commissions + payouts, feedback + Google reviews, report library (30+), dashboards |
| **M7 — Patient portal & shop** | 3 wks | Portal booking + payments + history, self-reschedule, shop + cart + Razorpay, promos, PWA |
| **M8 — Hardening & rollout** | 2 wks | Load tests, security review, data migration from existing records, staff training, branch-by-branch go-live |

Each milestone ships to a staging URL on Cloudflare with seed data; UAT sign-off per milestone.

---

## 10. Success Metrics
- 100% of appointments & invoices created in MAYUR within 1 month of go-live per branch.
- No-show rate reduced ≥ 25% after reminders enabled.
- Day-end reconciliation time < 10 minutes per branch.
- Billing: zero GST calculation defects in UAT invoice test pack.
- p95 page load < 2.5s on clinic broadband; calendar interactions < 300ms.
- ≥ 30% of returning patients booking via portal within 6 months.

## 11. Risks & Mitigations
| Risk | Mitigation |
|---|---|
| Message Central OTP limits / delivery | OTP-only usage keeps volume and DLT needs minimal; rate limits in MAYUR |
| GST edge cases (inclusive vs exclusive, package recognition) | CA review of invoice test pack before M3 exit |
| Photo storage costs/privacy | R2 lifecycle tiers; strict signed-URL access; consent gate |
| Next.js-on-Workers constraints (Node APIs, PDF gen) | Use vinext-supported APIs; render PDFs via headless service or @react-pdf in worker-compatible mode; validated in M1 spike |
| Scope creep vs Cliniceo parity | This PRD is the contract; change requests logged per milestone |
| Staff adoption across branches | Role-based training, in-app help center (TrueAtoms-style), phased rollout |

## 12. Open Questions (for Madhaav)
1. Number of branches at launch and their GSTINs (separate invoice series each)?
2. Existing data to migrate (Excel? another software?) and volume?
3. Max-discount caps and who can override?
4. Commission rules actually in use today (so M6 seeds real profiles)?
5. Languages needed for consents/messages (English/Hindi/Gujarati assumed)?
6. Product shop at launch or fast-follow?

---

*Prepared from detailed analysis of cliniceo.app/product, trueatoms.com (features, pricing, chains, and 59 help-center articles incl. booking, payments, packages, wallet, consumption, commissions, consent versioning), the TA-Klinik-Aesthetic Flutter patient app (API + screens), and Danphe Hospital EMR module patterns.*
