// [P4] NextAuth 配置（Credentials + JWT 策略；选型/设计见 docs/auth-nextauth-plan.md §2.2/§3.4）
import type { NextAuthOptions } from "next-auth";
import { createHash, randomUUID } from "node:crypto";
import CredentialsProvider from "next-auth/providers/credentials";
import { env } from "@/lib/env";
import { verifyPassword } from "@/lib/auth/password";
import { getOrCreateDeviceId } from "@/lib/auth/session";
import { getUserByUsername, getUserByEmail, createRefreshToken } from "@/lib/data/users";

const REFRESH_TOKEN_DAYS = 90;

export const authOptions: NextAuthOptions = {
  secret: env.NEXTAUTH_SECRET,
  session: { strategy: "jwt", maxAge: 30 * 86400 },
  // 自定义登录页（i18n 路由 /[locale]/login；未授权跳转由表单 server action 控制，此处仅供兜底）
  pages: { signIn: "/login" },
  providers: [
    CredentialsProvider({
      name: "credentials",
      credentials: {
        identifier: { label: "用户名或邮箱", type: "text" },
        password: { label: "密码", type: "password" },
      },
      async authorize(credentials) {
        const identifier = credentials?.identifier?.trim() ?? "";
        const password = credentials?.password ?? "";
        if (!identifier || !password) return null;
        const user = identifier.includes("@")
          ? await getUserByEmail(identifier.toLowerCase())
          : await getUserByUsername(identifier);
        if (!user || !user.isActive) return null;
        if (!verifyPassword(password, user.passwordHash)) return null;
        return { id: user.id, name: user.username, email: user.email, preferredLang: user.preferredLang, isActive: user.isActive };
      },
    }),
  ],
  callbacks: {
    jwt: async ({ token, user }) => {
      if (user) {
        token.uid = user.id;
        token.username = user.name ?? "";
        token.preferredLang = (user as { preferredLang?: string }).preferredLang ?? "zh-Hans";
      }
      return token;
    },
    session: async ({ session, token }) => {
      if (session.user) {
        session.user.id = (token.uid as string) ?? "";
        session.user.username = (token.username as string) ?? "";
        session.user.preferredLang = (token.preferredLang as string) ?? "zh-Hans";
      }
      return session;
    },
  },
  events: {
    // 设备登记（refresh_tokens 表 = 设备注册表；Credentials 登录成功时触发）
    async signIn({ user }) {
      if (!user?.id) return;
      const deviceId = await getOrCreateDeviceId();
      const jti = randomUUID();
      const token = randomUUID();
      await createRefreshToken({
        userId: user.id,
        deviceId,
        tokenHash: createHash("sha256").update(token).digest("hex"),
        jti,
        expiresAt: new Date(Date.now() + REFRESH_TOKEN_DAYS * 86400_000),
      });
    },
  },
};
