// [P4] 我的设备页（当前会话信息 + 退出；多设备列表/踢出需后端重构，已入 backlog）
import { setRequestLocale, getTranslations } from "next-intl/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth/config";
import { Card, CardContent } from "@/components/ui/card";
import { LogoutButton } from "@/components/logout-button";

export default async function DevicesPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("pages");
  const session = await getServerSession(authOptions);
  const user = session?.user;

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">{t("devices.title")}</h1>
      <Card>
        <CardContent className="space-y-3 text-sm">
          <div className="grid gap-1 sm:grid-cols-2">
            <div>
              <span className="text-muted-foreground">用户名：</span>
              <span className="font-medium">{user?.name ?? "—"}</span>
            </div>
            <div>
              <span className="text-muted-foreground">邮箱：</span>
              <span className="font-medium">{user?.email ?? "—"}</span>
            </div>
          </div>
          <p className="text-muted-foreground">
            当前为本机浏览器会话，采用无状态 JWT 登录，登录状态最长保留 30 天。
          </p>
          <p className="text-muted-foreground">
            旧版的多设备列表 / 踢出 / 重命名需要后端重构后才能提供，已列入后续排期（docs/backlog.md）。
          </p>
          <LogoutButton variant="button" />
        </CardContent>
      </Card>
    </div>
  );
}
