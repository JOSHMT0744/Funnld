import type { NextConfig } from "next";

// Sent with every response: HTTPS only, no MIME sniffing, no framing by
// other sites, a short referrer, and no camera, microphone or location.
const SECURITY_HEADERS = [
  { key: "Strict-Transport-Security", value: "max-age=31536000" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  // A self-contained server in .next/standalone, for the Docker image.
  output: "standalone",
  // Pages render per request where they read the session or the data.
  cacheComponents: true,
  poweredByHeader: false,
  headers() {
    // Plus: never in search results, whatever page a search engine finds.
    return [{ source: "/:path*", headers: [...SECURITY_HEADERS, { key: "X-Robots-Tag", value: "noindex, nofollow" }] }];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
