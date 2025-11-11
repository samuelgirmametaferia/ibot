import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    externalDir: true,
  },
  // Ensure native/binary and large server libs are not bundled, allowing Node.js to resolve them at runtime
  serverExternalPackages: ['nodemailer', '@prisma/client', 'prisma', 'bcrypt'],
};

export default nextConfig;
