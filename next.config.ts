import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  // Self-contained server bundle for hosts that copy .next/standalone.
  // Opt-in because Windows cannot create the symlinks the tracer needs; build
  // with NEXT_STANDALONE=1 on Linux when deploying the standalone flavour.
  ...(process.env.NEXT_STANDALONE === "1" ? { output: "standalone" as const } : {}),
  poweredByHeader: false,
  experimental: {
    serverActions: {
      bodySizeLimit: "1mb",
    },
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers:
          process.env.NODE_ENV === "production"
            ? [
                ...securityHeaders,
                { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
              ]
            : securityHeaders,
      },
    ];
  },
};

export default nextConfig;
