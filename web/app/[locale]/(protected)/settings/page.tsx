// [P4] 设置页（外观主题区已功能化；其余配置区按 2026-09-05 范围决策留空壳待后续）
import { cookies } from "next/headers";
import { setRequestLocale, getTranslations } from "next-intl/server";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { SettingsAppearance } from "@/components/settings-appearance";

export default async function SettingsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("pages");
  const theme = (await cookies()).get("ui.theme")?.value === "dark" ? "dark" : "light";

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">{t("settings.saveSettings")}</h1>

      {/* 外观主题 */}
      <Card>
        <CardHeader>
          <CardTitle>外观主题</CardTitle>
          <CardDescription>Pokémon 风格（亮/深），全局生效，按设备保存</CardDescription>
        </CardHeader>
        <CardContent>
          <SettingsAppearance initial={theme} />
        </CardContent>
      </Card>

      {/* 预留区（本次范围外，后续开放） */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">更多设置</CardTitle>
        </CardHeader>
        <CardContent className="py-6 text-center text-sm text-muted-foreground">
          本地模拟器路径 / 语言偏好等设置项将在后续版本开放。
        </CardContent>
      </Card>
    </div>
  );
}
