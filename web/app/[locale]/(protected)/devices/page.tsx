// [P4] 设备管理页面壳（Phase 3 模块填充：设备列表/登出/重命名）
import { setRequestLocale, getTranslations } from "next-intl/server";
import { Card, CardContent } from "@/components/ui/card";

export default async function DevicesPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("pages");

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">{t("devices.title")}</h1>
      <Card>
        <CardContent className="py-12 text-center text-muted-foreground">
          {t("devices.hint")}
        </CardContent>
      </Card>
    </div>
  );
}
