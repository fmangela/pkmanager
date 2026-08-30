// [P4] GBA 模拟器页（play/[saveFileId]；B2 守卫在布局层；ROM/存档经鉴权路由加载）
import { setRequestLocale, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { getSaveFileWithBytes } from "@/lib/data/saves";
import { requireUser } from "@/lib/actions/guard";
import { resolveGameId } from "@/lib/games";
import { GbaEmulatorPlayer } from "@/components/emulator-player";

export default async function PlayPage({
  params,
}: {
  params: Promise<{ locale: string; saveFileId: string }>;
}) {
  const { locale, saveFileId } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("pages");
  const userId = await requireUser();

  const save = await getSaveFileWithBytes(userId, saveFileId);
  if (!save) notFound();
  const gameId = resolveGameId(save.gameVersion);
  if (!gameId) {
    return (
      <div className="space-y-6">
        <h1 className="text-2xl font-semibold">{t("saves.title")} / 模拟器</h1>
        <p className="text-muted-foreground">该存档世代（Gen{save.generation}）暂不支持 GBA 模拟器。</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <h1 className="text-center text-xl font-semibold">{save.filename} — GBA 模拟器</h1>
      <GbaEmulatorPlayer
        romUrl={`/api/roms/${gameId}`}
        saveUrl={`/api/saves/${saveFileId}/download`}
        saveId={saveFileId}
      />
    </div>
  );
}
