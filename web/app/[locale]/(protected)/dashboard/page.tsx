// [P4] 工作台页面壳（Phase 3 模块填充；功能卡片复用旧 dashboard 结构）
import { setRequestLocale } from "next-intl/server";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const FEATURES = [
  { key: "saves", icon: "🎮", href: "/saves" },
  { key: "bank", icon: "🗂️", href: "/bank" },
  { key: "settings", icon: "⚙️", href: "/settings" },
] as const;

export default async function DashboardPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("pages");
  const tc = await getTranslations("common");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t("dashboard.title")}</h1>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {FEATURES.map(({ key, icon, href }) => (
          <Link key={key} href={href} className="group block h-full rounded-xl transition-colors hover:bg-accent/50">
            <Card className="h-full">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <span>{icon}</span>
                  {t(`dashboard.feature${key === "saves" ? "Saves" : key === "bank" ? "Bank" : "Settings"}Title`)}
                </CardTitle>
                <CardDescription>
                  {t(`dashboard.feature${key === "saves" ? "Saves" : key === "bank" ? "Bank" : "Settings"}Description`)}
                </CardDescription>
              </CardHeader>
              <CardContent className="text-sm font-medium text-primary">{tc("enter")} →</CardContent>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  );
}
