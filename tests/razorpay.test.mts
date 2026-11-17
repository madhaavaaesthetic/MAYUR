import { createHmac } from "node:crypto";
import { razorpayConfigured, razorpayWebhookConfigured, verifyWebhookSignature } from "@/lib/integrations/razorpay";

let pass = 0, fail = 0;
const eq = (label: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  ok ? pass++ : fail++;
  if (!ok) console.log("FAIL", label, "\n  got ", JSON.stringify(got), "\n  want", JSON.stringify(want));
};

// Placeholder secrets on the Worker mean "not connected".
process.env.RAZORPAY_KEY_ID = "not-configured";
process.env.RAZORPAY_KEY_SECRET = "not-configured";
process.env.RAZORPAY_WEBHOOK_SECRET = "not-configured";
eq("placeholder keys → not configured", razorpayConfigured(), false);
eq("placeholder webhook → not configured", razorpayWebhookConfigured(), false);
eq("placeholder rejects any signature", await verifyWebhookSignature("{}", "abc"), false);

process.env.RAZORPAY_KEY_ID = "rzp_test_abc123";
process.env.RAZORPAY_KEY_SECRET = "s3cr3t-key-value";
process.env.RAZORPAY_WEBHOOK_SECRET = "whsec-test-123";
eq("real-looking keys → configured", razorpayConfigured(), true);

const body = '{"event":"payment_link.paid","payload":{"payment":{"entity":{"id":"pay_1","amount":118000}}}}';
const good = createHmac("sha256", "whsec-test-123").update(body).digest("hex");
eq("valid signature", await verifyWebhookSignature(body, good), true);
eq("uppercase hex accepted", await verifyWebhookSignature(body, good.toUpperCase()), true);
eq("tampered body", await verifyWebhookSignature(body.replace("118000", "1"), good), false);
eq("wrong secret", await verifyWebhookSignature(body, createHmac("sha256", "other").update(body).digest("hex")), false);
eq("missing header", await verifyWebhookSignature(body, null), false);
eq("re-serialised JSON fails (raw body required)", await verifyWebhookSignature(JSON.stringify(JSON.parse(body), null, 1), good), false);

console.log(`${pass} passed, ${fail} failed`);
