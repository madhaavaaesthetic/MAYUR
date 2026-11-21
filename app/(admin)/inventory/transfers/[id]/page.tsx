import { redirect } from "next/navigation";

/** Transfer notifications from migration 040 link here; the screens live under /pharmacy. */
export default async function LegacyTransferLink({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/pharmacy/transfers/${id}`);
}
