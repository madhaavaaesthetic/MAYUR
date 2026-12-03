import { redirect } from "next/navigation";

/** The audit log became the activity log (own / center / all centers). Old links keep working. */
export default async function AuditPage({ searchParams }: { searchParams: Promise<{ table?: string; branch?: string }> }) {
  const { table, branch } = await searchParams;
  const p = new URLSearchParams({ view: "all", ...(table && { area: table }), ...(branch && { branch }) });
  redirect(`/activity?${p}`);
}
