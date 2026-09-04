// [P4] 站点根路由：已登录 → /dashboard，未登录 → /login（替换迁移骨架占位页）
import { redirect } from "@/i18n/navigation";
import { requireUser } from "@/lib/actions/guard";

export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  let authed = true;
  try {
    await requireUser();
  } catch {
    authed = false;
  }
  redirect({ href: authed ? "/dashboard" : "/login", locale });
}
