// One-off: create a super admin login when no one can sign in yet (the in-app "Create login" needs an existing admin).
// Usage:  node --env-file=.env.local scripts/bootstrap-admin.mjs <email> "<Full Name>" [BRANCH_CODE]
// Prints a temporary password once. Uses the secret key, so run it only on a trusted machine.
import { createClient } from "@supabase/supabase-js";

const [email, fullName, branchCode = "BAM"] = process.argv.slice(2);
if (!email || !fullName) {
  console.error('Usage: node --env-file=.env.local scripts/bootstrap-admin.mjs <email> "<Full Name>" [BRANCH_CODE]');
  process.exit(1);
}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secret = process.env.SUPABASE_SECRET_KEY;
if (!url || !secret) throw new Error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY must be set.");
const admin = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });

const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
const pick = () => {
  const limit = 256 - (256 % alphabet.length);
  const b = new Uint8Array(1);
  do crypto.getRandomValues(b);
  while (b[0] >= limit);
  return alphabet[b[0] % alphabet.length];
};
const password = [0, 1, 2].map(() => Array.from({ length: 4 }, pick).join("")).join("-");

const { data: branch, error: branchError } = await admin.from("branches").select("id, business_id").eq("code", branchCode).single();
if (branchError) throw new Error(`Branch ${branchCode} not found`);

const { data: created, error } = await admin.auth.admin.createUser({
  email: email.toLowerCase(),
  password,
  email_confirm: true,
  app_metadata: { kind: "staff" },
});
if (error) throw error;

const { error: staffError } = await admin.from("staff_profiles").insert({
  user_id: created.user.id,
  business_id: branch.business_id,
  role_key: "super_admin",
  home_branch_id: branch.id,
  full_name: fullName,
  email: email.toLowerCase(),
});
if (staffError) {
  await admin.auth.admin.deleteUser(created.user.id);
  throw staffError;
}

console.log(`Super admin created.\n  Email:    ${email.toLowerCase()}\n  Password: ${password}\n  Change it after first sign-in.`);
