// [P4] 认证 Server Actions（登录/注册前置检查 + 登出；会话由 NextAuth client signIn 建立）
// 设计：docs/auth-nextauth-plan.md §3.3/§3.4；v4 无服务端 signIn（next-auth/react 仅客户端），
// 故表单提交 = server action 前置检查（限速/创建用户）→ 客户端 signIn（NextAuth 签发会话）。
"use server";

import { z } from "zod";
import { getLocale } from "next-intl/server";
import { cookies } from "next/headers";
import { redirect } from "@/i18n/navigation";
import type { ActionResult } from "@/app/actions/types";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { getOrCreateDeviceId } from "@/lib/auth/session";
import { sanitize } from "@/lib/actions/guard";
import { rateLimit, clientIp } from "@/lib/rate-limit";
import { createUser, getUserByUsername, getUserByEmail, revokeRefreshToken } from "@/lib/data/users";

export type AuthState = ActionResult<unknown>;

// ── 注册（创建用户；会话由客户端 signIn 建立，设备登记在 NextAuth events.signIn）──
const registerSchema = z.object({
  username: z.string().min(3, "用户名至少 3 字符").max(50).regex(/^[a-zA-Z0-9_]+$/, "仅允许字母/数字/下划线"),
  email: z.string().email("邮箱格式不正确").max(255),
  password: z.string().min(8, "密码至少 8 位").max(128),
});

export async function registerAction(_prev: AuthState, formData: FormData): Promise<AuthState> {
  try {
    const parsed = registerSchema.safeParse({
      username: sanitize(formData.get("username")?.toString() ?? "", 50),
      email: sanitize(formData.get("email")?.toString() ?? "", 255).toLowerCase(),
      password: formData.get("password")?.toString() ?? "",
    });
    if (!parsed.success) {
      return { success: false, error: "表单校验失败", fieldErrors: parsed.error.flatten().fieldErrors };
    }
    const { username, email, password } = parsed.data;

    // B3 速率限制：注册 5 次/小时/IP
    const ip = await clientIp();
    const rl = rateLimit(`register:${ip}`, 5, 3600_000);
    if (!rl.ok) {
      return { success: false, error: `注册尝试过于频繁，请 ${Math.ceil(rl.retryAfterSec / 60)} 分钟后再试` };
    }

    // 唯一性预检（并发兜底由 DB unique 约束 + 错误捕获处理）
    if (await getUserByUsername(username)) return { success: false, error: "用户名已被占用" };
    if (await getUserByEmail(email)) return { success: false, error: "邮箱已被注册" };

    await createUser({ username, email, passwordHash: hashPassword(password) });

    // 确保设备 cookie（供 NextAuth events.signIn 设备登记）
    await getOrCreateDeviceId();
    return { success: true, data: undefined };
  } catch (e) {
    console.error("[registerAction]", e);
    if (e instanceof Error && e.message.includes("NEXT_REDIRECT")) throw e;
    if (e instanceof Error && e.message.includes("Unique constraint")) {
      return { success: false, error: "用户名或邮箱已被注册" };
    }
    return { success: false, error: e instanceof Error ? `注册失败: ${e.message}` : "注册失败" };
  }
}

// ── 登录前置检查（限速 + 凭证预检；实际登录由客户端 signIn 执行）──
const loginSchema = z.object({
  identifier: z.string().min(1, "请输入用户名或邮箱").max(255),
  password: z.string().min(1, "请输入密码").max(128),
});

export async function loginAction(_prev: AuthState, formData: FormData): Promise<AuthState> {
  try {
    const parsed = loginSchema.safeParse({
      identifier: sanitize(formData.get("identifier")?.toString() ?? "", 255),
      password: formData.get("password")?.toString() ?? "",
    });
    if (!parsed.success) {
      return { success: false, error: "表单校验失败", fieldErrors: parsed.error.flatten().fieldErrors };
    }
    const { identifier, password } = parsed.data;

    // B3 速率限制：登录 10 次/分钟/IP
    const ip = await clientIp();
    const rl = rateLimit(`login:${ip}`, 10, 60_000);
    if (!rl.ok) {
      return { success: false, error: `尝试过于频繁，请 ${rl.retryAfterSec} 秒后再试` };
    }

    // 确保设备 cookie（供 NextAuth events.signIn 设备登记）
    await getOrCreateDeviceId();

    // 凭证预检（快速失败，避免无效凭证进入 NextAuth 流程；与 authorize 校验一致）
    const user = identifier.includes("@")
      ? await getUserByEmail(identifier.toLowerCase())
      : await getUserByUsername(identifier);
    if (!user || !user.isActive || !verifyPassword(password, user.passwordHash)) {
      return { success: false, error: "用户名/邮箱或密码错误" };
    }
    return { success: true, data: undefined };
  } catch (e) {
    console.error("[loginAction]", e);
    return { success: false, error: "用户名/邮箱或密码错误" };
  }
}

// ── 登出（撤销设备登记 + 清除 NextAuth 会话 cookie）──
export async function logoutAction(): Promise<void> {
  const deviceId = await getOrCreateDeviceId();
  await revokeRefreshToken(deviceId);
  const store = await cookies();
  store.delete("next-auth.session-token");
  store.delete("__Secure-next-auth.session-token");
  const locale = await getLocale();
  redirect({ href: "/login", locale });
}
