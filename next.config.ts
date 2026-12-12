import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Keep MapLibre on the client bundle path after `npm install`.
  transpilePackages: ["maplibre-gl"],
};

export default nextConfig;
