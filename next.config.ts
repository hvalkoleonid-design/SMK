import type { NextConfig } from "next";

const STANDALONE = process.env.NEXT_PUBLIC_STANDALONE === "1";
const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

// Серверная версия: фронтенд проксирует /api/v1/* на FastAPI.
const BACKEND_URL = process.env.BACKEND_URL ?? "http://127.0.0.1:8000";

const serverConfig: NextConfig = {
  async rewrites() {
    return [
      {
        source: "/api/v1/:path*",
        destination: `${BACKEND_URL}/api/v1/:path*`,
      },
    ];
  },
};

// Автономная версия: статический сайт (папка out), который работает без сервера и без установки.
const standaloneConfig: NextConfig = {
  output: "export",
  trailingSlash: true,
  basePath: BASE_PATH,
};

const nextConfig: NextConfig = STANDALONE ? standaloneConfig : serverConfig;

export default nextConfig;
