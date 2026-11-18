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
    workersDev: true,
    previewUrls: false,
    // Request logs for debugging. Query strings are redacted: patient searches put names/phones in the URL.
    observability: { enabled: true, redactQueryString: true },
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
      // Server-only secret, set with the Cloudflare secrets API / dashboard, never committed.
      SUPABASE_SECRET_KEY: bindings.secret(),
      // Shared with the website's server (Vercel env MAYUR_API_KEY) for the /api/public booking API.
      WEBSITE_API_KEY: bindings.secret(),
      // Message Central: SMS OTP only (no SMS notifications, no WhatsApp). Client-owned account.
      MC_CUSTOMER_ID: bindings.secret(),
      MC_AUTH_TOKEN: bindings.secret(),
      // Razorpay (client account). Placeholder "not-configured" until the client shares live keys.
      RAZORPAY_KEY_ID: bindings.secret(),
      RAZORPAY_KEY_SECRET: bindings.secret(),
      RAZORPAY_WEBHOOK_SECRET: bindings.secret(),
    },
  }),
});
