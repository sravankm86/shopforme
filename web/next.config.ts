import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  images: {
    // Images are served via short-lived private Cloudflare R2 signed URLs
    unoptimized: true,
  },
};

export default nextConfig;
