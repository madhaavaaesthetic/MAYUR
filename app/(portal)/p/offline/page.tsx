import type { Metadata } from "next";

export const metadata: Metadata = { title: "Offline" };

/** Shown by the portal service worker when there is no connection. No personal data. */
export default function OfflinePage() {
  return (
    <main className="theme-madhaav flex min-h-screen flex-col items-center justify-center gap-3 bg-shell px-6 text-center">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/brand/madhaav-logo.png" alt="Madhaav Aesthetic" className="h-auto w-40" />
      <h1 className="font-display text-2xl text-text">You are offline</h1>
      <p className="max-w-xs text-sm text-text-muted">Check your internet connection and try again. Your bookings and records load as soon as you are back online.</p>
      <a href="/p" className="rounded-full bg-primary px-5 py-2 text-sm font-semibold text-white">
        Try again
      </a>
    </main>
  );
}
