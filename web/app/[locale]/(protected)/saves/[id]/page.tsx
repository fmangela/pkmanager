// [P4] 存档编辑器页（真实数据：getSaveDetail → SaveEditor；B2 守卫在布局层）
import { setRequestLocale, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { getSaveDetail } from "@/app/actions/saves";
import { SaveEditor } from "@/components/save-editor";

export default async function SaveEditorPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("pages");

  let detail;
  try {
    detail = await getSaveDetail(id);
  } catch {
    notFound();
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">
        {t("saves.title")}{" "}
        <span className="text-muted-foreground">/ {detail.filename}</span>
      </h1>
      <SaveEditor detail={detail} />
    </div>
  );
}
