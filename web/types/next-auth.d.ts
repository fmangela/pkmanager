// [P4] NextAuth v4 类型扩展（模块增强：Session.user 业务字段 + JWT token 载荷）
import { DefaultSession, DefaultUser } from "next-auth";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      username: string;
      preferredLang: string;
    } & DefaultSession["user"];
  }

  interface User extends DefaultUser {
    preferredLang?: string;
    isActive?: boolean;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    uid?: string;
    username?: string;
    preferredLang?: string;
  }
}
