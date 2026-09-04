"use client";

// [P4] 退出登录按钮（客户端；next-auth v4 无服务端 signOut，须用 next-auth/react）
// 注：按钮文案硬编码中文（与受保护区内其余中文文案一致；i18n 各 locale 键不齐备）
import { signOut } from "next-auth/react";
import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";

export function LogoutButton({ variant = "item" }: { variant?: "item" | "button" }) {
  const doSignOut = () => void signOut({ callbackUrl: "/login" });

  if (variant === "button") {
    return (
      <Button type="button" variant="outline" onClick={doSignOut}>
        <LogOut className="size-4" />
        退出登录
      </Button>
    );
  }
  return (
    <button
      type="button"
      onClick={doSignOut}
      className="flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
    >
      <LogOut className="size-4" />
      退出登录
    </button>
  );
}
