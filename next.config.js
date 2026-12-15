/** @type {import('next').NextConfig} */
const nextConfig = {
  serverExternalPackages: ["pg", "exceljs", "bcryptjs"],
  experimental: {
    // Vercel Functions accept at most 4.5 MB per request; see src/lib/limits.ts.
    serverActions: { bodySizeLimit: 4_450_000 },
  },
};

module.exports = nextConfig;
