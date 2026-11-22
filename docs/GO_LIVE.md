# MAYUR go-live runbook

Plan: one pilot branch for two weeks, fix what comes up, then the other two branches.

## 1. Before the pilot (one-time)

| # | Step | Who | Done |
|---|---|---|---|
| 1 | Razorpay: Worker secrets `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`; webhook to `/api/webhooks/razorpay` with `payment_link.paid / expired / cancelled`; Payment Links enabled | Client (Cloudflare + Razorpay dashboards) | ☐ |
| 2 | First live payment of ₹1–10 on a test bill, then refund it from Razorpay | Developer + client | ☐ |
| 3 | Resend: verify the clinic's sending domain; add `RESEND_API_KEY` Worker secret (emails: reminders, receipts, reschedule links) | Client | ☐ |
| 4 | Custom domain (e.g. `app.madhaavaaesthetic.com` for staff and `/p` for patients) on the Worker; update the Razorpay webhook URL and the website's API base URL | Client + developer | ☐ |
| 5 | Website booking API key: make sure the Worker secret `WEBSITE_API_KEY` matches the website's | Developer | ☐ |
| 6 | Clinic information form: run `python scripts/import/client_form.py <form.xlsx>` → send the HTML report to the clinic → fix errors → sign-off → run with `--commit` | Developer + clinic | ☐ |
| 7 | Staff logins: Staff → create a login for each person; they sign in once and acknowledge their SOP | Super admin | ☐ |
| 8 | Prices per branch, packages, GST / SAC confirmed by the CA; consent forms published | Super admin | ☐ |
| 9 | Pharmacy: opening stock counted; shop products published (optional) | Pharmacist | ☐ |
| 10 | Training: each role reads its guide (Help, or `business/training/MAYUR_Staff_Guide.pdf`) and does a practice day on test patients | Center Head | ☐ |
| 11 | Click-by-click test of every screen in the browser (staff roles + patient portal on a phone); Lighthouse PWA check on `/p` | Developer + client | ☐ |
| 12 | Security: `scripts/security-audit.sql`, `pnpm audit --prod`, pen-test checklist in `docs/SECURITY.md` | Developer | ☐ |
| 13 | Supabase plan with daily backups / point-in-time recovery switched on | Client | ☐ |

## 2. Pilot (2 weeks, one branch)

- Day 1: developer on call during clinic hours. Paper backup of the appointment list for the day.
- Every evening: the day closes in MAYUR (checklists + financial closure); compare collections with the cash book.
- Watch: Cloudflare → Workers → mayur → Logs / Observability (errors), Supabase → Logs (database errors), the bell notifications.
- Collect every problem in one list with the screen, time and who; fix daily, deploy in the evening (Workers Builds deploys on push to `main`).

## 3. Other branches

- Same checklist rows 7–10 for the branch's staff; switch on online booking for its services.
- Super admin watches the branch comparison on the dashboard for the first week.

## 4. If something goes wrong

- A bad deploy: Cloudflare → Workers → mayur → Deployments → roll back to the previous version (database migrations are additive, so older code keeps working).
- Database mistake: restore from Supabase backups (point-in-time if enabled); never run DELETE / DROP by hand.
- Payments: Razorpay is the source of truth; a missed webhook can be re-sent from the Razorpay dashboard (events are applied once).
