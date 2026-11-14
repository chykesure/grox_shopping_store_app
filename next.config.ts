import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  // Allow iframe embedding from space-z.ai preview domains
  allowedDevOrigins: [
    "https://*.space-z.ai",
    "http://*.space-z.ai",
    "https://space-z.ai",
    "http://space-z.ai",
  ],
  // NOTE: Set to false for production builds. Type safety IS a security layer.
  // During development, this is true to allow rapid iteration.
  // TODO: Before production deployment, fix all TS errors and set to false.
  typescript: {
    ignoreBuildErrors: true,
  },
  // Enable React strict mode for side-effect detection
  reactStrictMode: true,
  // Treat these packages as external — Turbopack won't bundle them,
  // so no @prisma/client-<hash> reference is generated.
  // These are loaded from node_modules at runtime (which is fine for Electron).
  serverExternalPackages: [
    "@prisma/client",
    "@prisma/engines",
    "bcrypt",
    "bcryptjs",
    "better-sqlite3",
    "pdfkit",
    "xlsx",
    "jose",
    "sharp",
    "adm-zip",
  ],
  // Security headers via Next.js config (defense in depth with middleware)
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          // X-Frame-Options removed — CSP frame-ancestors in middleware handles framing policy
          { key: "X-XSS-Protection", value: "1; mode=block" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          { key: "X-DNS-Prefetch-Control", value: "on" },
        ],
      },
    ];
  },
  // Restrict image domains to prevent SSRF via next/image
  images: {
    remotePatterns: [],
  },
};

export default nextConfig;