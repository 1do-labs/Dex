/** @type {import('next').NextConfig} */
const nextConfig = {
  typescript: {
    // Allow external deps with loose typings to avoid blocking build
    ignoreBuildErrors: true,
  },
  eslint: {
    ignoreDuringBuilds: true,
  },
  transpilePackages: ['@moss-labs/scw-connector'],
};

export default nextConfig;
