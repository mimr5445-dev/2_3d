import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    unoptimized: true,
  },
  // The preview is served from a proxied host (https://<port>-<sandboxId>.e2b.app), which is
  // a different origin than 127.0.0.1. Without this Next dev refuses cross-origin /_next
  // requests and the studio boots to a blank canvas.
  allowedDevOrigins: ["*.e2b.app"],
  serverExternalPackages: ["pg"],
  experimental: {
    serverActions: {
      bodySizeLimit: "30mb",
    },
  },
};

export default nextConfig;
