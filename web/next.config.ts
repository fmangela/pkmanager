import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./i18n/request.ts");

const nextConfig: NextConfig = {
  experimental: {
    useTypeScriptCli: false,
  },
  // 允许局域网 IP 访问 dev 服务器（HMR 等 dev 资源）
  allowedDevOrigins: ["192.168.198.7", "localhost", "127.0.0.1"],
  // WASM 模拟器（mGBA/melonDS）需要 SharedArrayBuffer → COOP/COEP 跨源隔离
  // 与旧 Vite 配置（client/vite.config.ts）保持一致：
  //   Cross-Origin-Opener-Policy: same-origin
  //   Cross-Origin-Embedder-Policy: credentialless
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          { key: "Cross-Origin-Embedder-Policy", value: "credentialless" },
        ],
      },
    ];
  },
  // 精灵图 CDN（PokeAPI sprites via jsdelivr，源 client/src/lib/spriteUrl.ts）
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "gcore.jsdelivr.net",
        pathname: "/gh/PokeAPI/sprites@master/**",
      },
    ],
  },
};

export default withNextIntl(nextConfig);
