import { useTranslations } from "next-intl";

// 迁移骨架首页（Phase 3 将替换为真实页面）
export default function HomePage() {
  const t = useTranslations("common");
  return (
    <main id="main-content" className="flex min-h-screen flex-col items-center justify-center gap-6 p-8">
      <h1 className="text-4xl font-bold tracking-tight">PkManager</h1>
      <p className="text-lg text-muted-foreground">{t("settings")}</p>
      <p className="text-sm text-muted-foreground">
        Next.js App Router migration skeleton — i18n: {t("save")} / {t("cancel")} / {t("upload")}
      </p>
    </main>
  );
}
