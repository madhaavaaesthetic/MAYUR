"use client";

import { ErrorScreen } from "@/components/layout/error-screen";

/** Any page that fails to render. Script files that failed to load after a deploy are repaired automatically. */
export default function ErrorPage({ error }: { error: Error & { digest?: string } }) {
  return <ErrorScreen error={error} />;
}
