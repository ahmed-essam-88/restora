/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  experimental: { serverComponentsExternalPackages: ["pg", "@electric-sql/pglite"] },
  eslint: { ignoreDuringBuilds: true },
};
export default nextConfig;
