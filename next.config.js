/** @type {import('next').NextConfig} */
const nextConfig = {
  serverExternalPackages: ["pg", "exceljs", "bcryptjs"],
  experimental: {
    serverActions: { bodySizeLimit: "6mb" },
  },
};

module.exports = nextConfig;
