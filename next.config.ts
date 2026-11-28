import type { NextConfig } from "next";

// Low-risk hardening headers. No CSP on purpose: Clerk, Next and inline scripts need a tuned policy that should be tested separately.
const SECURITY_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: SECURITY_HEADERS }];
  },
  async redirects() {
    return [
      { source: "/projects", destination: "/ideas", permanent: true },
      { source: "/submit-project", destination: "/submit", permanent: true },
      { source: "/submit-project/:path*", destination: "/submit/:path*", permanent: true },
    ];
  },
};

export default nextConfig;
