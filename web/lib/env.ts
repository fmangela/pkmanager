// [P2] 规范 4.2：环境变量统一经 Zod 校验导出，业务代码禁止直接读 process.env
import { z } from "zod";

const envSchema = z.object({
  // 服务端密钥，严禁 NEXT_PUBLIC_ 前缀
  DATABASE_URL: z.string().min(1, "DATABASE_URL 必填"),
  // PKHeX sidecar 地址（默认本机 5080）
  SIDECAR_URL: z.string().url().default("http://127.0.0.1:5080"),
  // NextAuth 会话签名密钥（生产必须 32+ 字节随机值；替代原自研 AUTH_SECRET）
  NEXTAUTH_SECRET: z.string().min(32, "NEXTAUTH_SECRET 至少 32 字符"),
  // NextAuth 站点地址（dev 默认 localhost:3000；https 场景由 .env 覆盖）
  NEXTAUTH_URL: z.string().url().default("http://localhost:3000"),
});

export const env = envSchema.parse({
  DATABASE_URL: process.env.DATABASE_URL,
  SIDECAR_URL: process.env.SIDECAR_URL,
  NEXTAUTH_SECRET: process.env.NEXTAUTH_SECRET,
  NEXTAUTH_URL: process.env.NEXTAUTH_URL,
});

export type Env = z.infer<typeof envSchema>;
