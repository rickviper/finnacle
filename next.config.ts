import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  typescript: {
    // Type errors must fail the build. `npx tsc --noEmit` is also clean.
    ignoreBuildErrors: false,
  },
};

export default nextConfig;