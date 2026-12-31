/** @type {import('next').NextConfig} */
const nextConfig = {
  // Keep the dev server's manifests and static assets separate from production builds.
  // `next build` writes to `.next`; `next dev` uses `.next-dev` so builds cannot
  // replace the files currently served to the local browser.
  distDir: process.env.NODE_ENV === 'development' ? '.next-dev' : '.next',
  async rewrites() {
    const sciBackend =
      process.env.COMPETITOR_INTELLIGENCE_BACKEND_URL || 'http://localhost:4000';
    return [
      {
        source: '/api/v1/:path*',
        destination: `${sciBackend}/api/v1/:path*`,
      },
      {
        source: '/api/sci/:path*',
        destination: `${sciBackend}/api/v1/:path*`,
      },
    ];
  },
};

export default nextConfig;
