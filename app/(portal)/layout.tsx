import type { Metadata } from "next";

/** Everything under /p is the clinic's patient-facing side: titles read "… · Madhaav Aesthetic", never MAYUR. */
export const metadata: Metadata = {
  title: { default: "Madhaav Aesthetic", template: "%s · Madhaav Aesthetic" },
  icons: { icon: "/p/icon-192.png", apple: "/p/icon-192.png" },
};

export default function PortalRootLayout({ children }: { children: React.ReactNode }) {
  return children;
}
