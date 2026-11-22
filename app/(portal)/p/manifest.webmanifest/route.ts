/** Web app manifest for the patient portal (installable on Android / iOS home screens). */
export function GET() {
  return Response.json(
    {
      name: "MAYUR · My clinic",
      short_name: "MAYUR",
      description: "Book visits, see your bills, treatments and prescriptions, and shop for skin and hair care.",
      start_url: "/p",
      scope: "/p/",
      display: "standalone",
      orientation: "portrait",
      background_color: "#f4f8fc",
      theme_color: "#0a4db3",
      icons: [
        { src: "/p/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
        { src: "/p/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any maskable" },
      ],
    },
    { headers: { "Content-Type": "application/manifest+json", "Cache-Control": "public, max-age=3600" } },
  );
}
