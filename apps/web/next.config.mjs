/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  images: {
    unoptimized: true,
  },
  async rewrites() {
    const internalApi =
      process.env.INTERNAL_API_URL || 'http://127.0.0.1:4000/api/v1';
    return [
      {
        source: '/api/v1/:path*',
        destination: `${internalApi.replace(/\/$/, '')}/:path*`,
      },
    ];
  },
};

export default nextConfig;
