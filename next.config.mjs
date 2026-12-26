/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Story JSON files are read from disk at runtime; make sure Vercel bundles them.
  outputFileTracingIncludes: {
    "/**": ["./content/**/*"],
  },
  async headers() {
    return [
      {
        // The service worker must never be cached for long, or updates get stuck.
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
    ];
  },
};

export default nextConfig;
