// [P4] 受保护区域布局（替代旧 ProtectedRoute；B2 鉴权门卫接线）
// 认证：NextAuth JWT 会话（requireUser → getServerSession）；未登录重定向 /login。
import { redirect } from "@/i18n/navigation";
import { requireUser } from "@/lib/actions/guard";
import { AppSidebar } from "@/components/app-sidebar";

export default async function ProtectedLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  try {
    await requireUser();
  } catch {
    redirect({ href: "/login", locale });
  }

  return (
    <div className="flex h-full min-h-screen">
      <AppSidebar />
      <main id="main-content" className="flex-1 min-w-0 overflow-y-auto p-6">
        {children}
      </main>
    </div>
  );
}
