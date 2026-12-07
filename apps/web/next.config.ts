import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Build acceptance artifacts separately from a manually running production-mode test server.
  distDir: process.env.ITDMS_ACCEPTANCE_BUILD === "5" ? ".next-acceptance-5" : process.env.ITDMS_ACCEPTANCE_BUILD === "4" ? ".next-acceptance-4" : process.env.ITDMS_ACCEPTANCE_BUILD === "3" ? ".next-acceptance-3" : process.env.ITDMS_ACCEPTANCE_BUILD === "2" ? ".next-acceptance-next" : process.env.ITDMS_ACCEPTANCE_BUILD === "1" ? ".next-acceptance" : ".next",
  poweredByHeader: false,
  // Pin the workspace root: a stray lockfile elsewhere on a client PC must not change tracing/build output.
  outputFileTracingRoot: path.join(__dirname, "../.."),
  experimental: {
    optimizePackageImports: ["lucide-react", "recharts"],
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
  },
};

export default nextConfig;
