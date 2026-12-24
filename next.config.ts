import type { NextConfig } from "next";

// `npm run build:mobile` sets MOBILE_BUILD=1 to emit a static site in ./out
// that Capacitor bundles into the Android app.
const mobile = process.env.MOBILE_BUILD === "1";

const nextConfig: NextConfig = {
  devIndicators: false,
  poweredByHeader: false,
  turbopack: { root: process.cwd() },
  ...(mobile && { output: "export", images: { unoptimized: true } }),
};

export default nextConfig;
