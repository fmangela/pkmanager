// [P4] 认证表单（客户端：先 server action 前置检查 → NextAuth client signIn 建立会话）
// v4 无服务端 signIn，登录/注册成功后的会话签发走 next-auth/react（标准 App Router 模式）
"use client";

import { useState } from "react";
import { signIn } from "next-auth/react";
import { AlertCircle } from "lucide-react";
import { useRouter } from "@/i18n/navigation";
import type { ActionResult } from "@/app/actions/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function AuthForm({
  action,
  mode,
  fields,
  submitLabel,
  children,
}: {
  action: (prev: ActionResult<unknown>, formData: FormData) => Promise<ActionResult<unknown>>;
  mode: "login" | "register";
  fields: Array<{ name: string; label: string; type?: string; placeholder?: string; autoComplete?: string }>;
  submitLabel: string;
  children?: React.ReactNode;
}) {
  const [state, setState] = useState<ActionResult<unknown>>({ success: false, error: "" });
  const [pending, setPending] = useState(false);
  const router = useRouter();

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPending(true);
    const formData = new FormData(e.currentTarget);
    try {
      // 1) server action 前置检查（限速 / 创建用户）
      const result = await action(state, formData);
      if (!result.success) {
        setState(result);
        return;
      }
      // 2) NextAuth client signIn（签发 JWT 会话 cookie）
      const identifier = (formData.get(mode === "login" ? "identifier" : "username") ?? "").toString();
      const password = (formData.get("password") ?? "").toString();
      try {
        const res = await signIn("credentials", { identifier, password, redirect: false });
        if (!res?.ok) {
          setState({ success: false, error: "用户名/邮箱或密码错误" });
          return;
        }
        router.push("/dashboard");
        router.refresh();
      } catch {
        setState({ success: false, error: "用户名/邮箱或密码错误" });
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      {fields.map((f) => (
        <div key={f.name} className="space-y-2">
          <Label htmlFor={f.name}>{f.label}</Label>
          <Input
            id={f.name}
            name={f.name}
            type={f.type ?? "text"}
            placeholder={f.placeholder}
            autoComplete={f.autoComplete}
            required
            aria-invalid={!!state.fieldErrors?.[f.name]}
          />
          {state.fieldErrors?.[f.name]?.map((msg) => (
            <p key={msg} className="text-xs text-destructive">
              {msg}
            </p>
          ))}
        </div>
      ))}

      {state.success === false && state.error && (
        <p className="flex items-center gap-2 text-sm text-destructive">
          <AlertCircle className="size-4" />
          {state.error}
        </p>
      )}

      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? "..." : submitLabel}
      </Button>
      {children}
    </form>
  );
}
