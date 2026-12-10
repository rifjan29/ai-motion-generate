/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  devIndicators: false,
  output: 'standalone',
  allowedDevOrigins: [
    '**.run.app',
    '**.vercel.app',
    '**.googleusercontent.com',
    'localhost',
    '127.0.0.1',
  ],
  experimental: {
    serverActions: {
      bodySizeLimit: '4mb',
      allowedOrigins: [
        '**.run.app',
        '**.vercel.app',
        '**.googleusercontent.com',
        'localhost:3000',
        '127.0.0.1:3000',
      ],
    },
  },
};

export default nextConfig;
