import { bindings, defineConfig, defineWorker } from "cf/config";

// Client-owned Cloudflare account (macaaestheticthane@gmail.com). Never deploy MAYUR anywhere else.
const CLIENT_ACCOUNT_ID = "e8a1d98ced2fdbf012c3325e9f2178d3";

export default defineConfig({
  accountId: CLIENT_ACCOUNT_ID,
  worker: defineWorker({
    name: "mayur",
    entrypoint: "vinext/server/fetch-handler",
    compatibilityDate: "2026-11-16",
    compatibilityFlags: ["nodejs_compat"],
    // mayur360.com is the only address (custom domain, attached via the API). The old
    // mayur.madhaav-aesthetic.workers.dev address is switched off (24 Nov 2026).
    workersDev: false,
    previewUrls: false,
    // Request logs for debugging. Query strings are redacted: patient searches put names/phones in the URL.
    observability: { enabled: true, redactQueryString: true },
    // Run next to the database (Supabase, AWS Mumbai). Indian visitors are served from Paris/Marseille,
    // and every page makes many Supabase calls; from there each is a long round trip to Mumbai.
    // Smart Placement (12-17 Dec) chose to stay put: responses carried "cf-placement: local-CDG" and even
    // /help took 0.9-2.5 s. Targeted placement pays one edge->Mumbai hop per request instead of one per query.
    placement: { region: "aws:ap-south-1" },
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"],
    },
    env: {
      ASSETS: bindings.assets(),
      // Public values (the publishable key is safe to expose; RLS protects the data).
      NEXT_PUBLIC_SUPABASE_URL: bindings.text("https://fhvizzdeyxtbstxqhted.supabase.co"),
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: bindings.text("sb_publishable_iXqxfUt3GLhg6BI8eduHiA_k0CIRmKH"),
      // The app's one public address (custom domain on this account's zone mayur360.com). Links in
      // messages, QR posters and payment callbacks use it; workers.dev browser visits redirect to it.
      APP_URL: bindings.text("https://mayur360.com"),
      // Email (Resend; both domains verified). Patients hear from the clinic, staff from the software.
      RESEND_FROM_PATIENTS: bindings.text("Madhaav Aesthetic <no-reply@madhaavaaesthetic.com>"),
      RESEND_FROM_STAFF: bindings.text("MAYUR <no-reply@mayur360.com>"),
      // Server-only secret, set with the Cloudflare secrets API / dashboard, never committed.
      SUPABASE_SECRET_KEY: bindings.secret(),
      // Shared with the website's server (Vercel env MAYUR_API_KEY) for the /api/public booking API.
      WEBSITE_API_KEY: bindings.secret(),
      // 2Factor.in: SMS OTP only (no SMS notifications, no WhatsApp). MAYUR makes the code; 2Factor delivers it.
      TWOFACTOR_API_KEY: bindings.secret(),
      TWOFACTOR_OTP_TEMPLATE: bindings.text("OTP1"),
      // Razorpay (client account). Placeholder "not-configured" until the client shares live keys.
      RAZORPAY_KEY_ID: bindings.secret(),
      RAZORPAY_KEY_SECRET: bindings.secret(),
      RAZORPAY_WEBHOOK_SECRET: bindings.secret(),
      // Resend API key (client account), set through the secrets API.
      RESEND_API_KEY: bindings.secret(),
    },
  }),
});
