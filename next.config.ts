import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    // Pages are live clinic data: going back to Patients or the calendar must show what was just
    // added (a walk-in registered a few seconds ago), not a copy kept from the last visit.
    // Hover-warmed links keep a short cache so the click itself stays instant.
    staleTimes: { dynamic: 0, static: 30 },
  },
};

export default nextConfig;
