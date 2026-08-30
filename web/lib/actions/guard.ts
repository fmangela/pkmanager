// [P4] B2 三步前置门卫（规范 §7.3 强制项）：
//   1) 鉴权 requireUser() → 2) ownership assertOwned() → 3) Zod safeParse parse()
//   外加 B3：sanitize() 字符串清洗。所有 Server Action 首行调用。
// 设计：docs/server-actions-design.md §0。
import type { ZodType } from "zod";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth/config";
import { prisma } from "@/lib/prisma";

// ── 错误模型（UI 层 useActionState + sonner 展示）─────────────
export class AuthError extends Error {
  constructor(message = "未认证") {
    super(message);
    this.name = "AuthError";
  }
}
export class ForbiddenError extends Error {
  constructor(message = "无权访问该资源") {
    super(message);
    this.name = "ForbiddenError";
  }
}
export class ValidationError extends Error {
  issues: unknown[];
  constructor(issues: unknown[], message = "参数校验失败") {
    super(message);
    this.name = "ValidationError";
    this.issues = issues;
  }
}

// ── 1) 鉴权（NextAuth JWT 会话）────────────────────────────
export async function requireUser(): Promise<string> {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) throw new AuthError();
  return userId;
}

// ── 2) ownership（资源归属校验；where 内联优先，此处兜底）─────
export async function assertOwned(userId: string, kind: "save" | "bank" | "setting", id: string) {
  const owned =
    kind === "save"
      ? await prisma.saveFile.findFirst({ where: { id, userId }, select: { id: true } })
      : kind === "bank"
        ? await prisma.bankPokemon.findFirst({ where: { id, userId }, select: { id: true } })
        : await prisma.userSetting.findFirst({ where: { userId, key: id }, select: { key: true } });
  if (!owned) throw new ForbiddenError();
}

// ── 3) Zod safeParse ───────────────────────────────────────
export function parse<T>(schema: ZodType<T>, input: unknown): T {
  const r = schema.safeParse(input);
  if (!r.success) throw new ValidationError(r.error.issues);
  return r.data;
}

// ── B3 清洗：trim + 去控制字符 + 截断到列上限 ────────────────
export function sanitize(value: string, maxLen = 200): string {
  return value.replace(/[\u0000-\u001F\u007F]/g, "").trim().slice(0, maxLen);
}
