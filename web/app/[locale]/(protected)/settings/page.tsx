// [P4] 设置页面壳（Phase 3 模块填充：key-value 设置表单）
import { setRequestLocale, getTranslations } from "next-intl/server";
import { Card, CardContent } from "@/components/ui/card";

export default async function SettingsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("pages");

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">{t("settings.saveSettings")}</h1>
      <Card>
        <CardContent className="py-12 text-center text-muted-foreground">
          {t("settings.deviceScopedHint")}
        </CardContent>
      </Card>
    </div>
  );
}
