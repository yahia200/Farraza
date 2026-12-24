import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  experimental: {
    agentFeedback: true,
    agentUpgrade: "security",
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  allowedDevOrigins: ['192.168.1.100'],
  // A candidate was ?application=<id> on the Candidates page before it had a route of its own, so old
  // links still open it (the other query values, ?view= among them, pass through).
  // app/api-reference/config/next-config-js/redirects.md, "Header, Cookie, and Query Matching".
  async redirects() {
    return [
      {
        source: "/dashboard/:companySlug/jobs/:jobSlug/candidates",
        has: [{ type: "query", key: "application", value: "(?<applicationId>[0-9a-fA-F-]+)" }],
        destination: "/dashboard/:companySlug/jobs/:jobSlug/candidates/:applicationId",
        permanent: false,
      },
    ];
  },
  // Security headers on every page. Only the CSP directives that need no nonce
  // are set: a script-src with nonces forces dynamic rendering and is
  // incompatible with Partial Prerendering (01-app/02-guides/content-security-policy.md).
  // frame-ancestors replaces X-Frame-Options (01-app/03-api-reference/05-config/
  // 01-next-config-js/headers.md).
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'" },
          { key: "Strict-Transport-Security", value: "max-age=63072000" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
  },
};

export default nextConfig;
