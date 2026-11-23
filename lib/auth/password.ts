import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export type PasswordState = { error?: string; ok?: string };

/**
 * Change the signed-in staff member's password and clear the "must change" flag that temporary
 * passwords carry (app_metadata.must_change_password, set when a login is created or reset).
 * The session is refreshed so the new token no longer carries the flag.
 */
export async function setOwnPassword(password: string, confirm: string): Promise<PasswordState> {
  if (password.length < 10) return { error: "Use at least 10 characters." };
  if (password.length > 72) return { error: "Use at most 72 characters." };
  if (password !== confirm) return { error: "The two passwords don't match." };
  if (/^[A-Za-z0-9]{4}-[A-Za-z0-9]{4}-[A-Za-z0-9]{4}$/.test(password)) return { error: "Choose your own password, not the temporary one." };

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { error: "Please sign in again." };
  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    if (/different|same/i.test(error.message)) return { error: "Choose a password different from the current one." };
    if (/weak|pwned|leaked|compromised/i.test(error.message)) return { error: "That password has appeared in a data breach. Choose another." };
    return { error: "Couldn't change the password." };
  }
  if ((auth.user.app_metadata as { must_change_password?: boolean } | undefined)?.must_change_password) {
    await createAdminClient().auth.admin.updateUserById(auth.user.id, { app_metadata: { ...auth.user.app_metadata, must_change_password: false } });
    await supabase.auth.refreshSession();
  }
  return { ok: "Password changed." };
}
