// [P4] NextAuth 路由处理器（Credentials 登录端点：/api/auth/[...nextauth]）
import NextAuth from "next-auth";
import { authOptions } from "@/lib/auth/config";

const handler = NextAuth(authOptions);

export { handler as GET, handler as POST };
