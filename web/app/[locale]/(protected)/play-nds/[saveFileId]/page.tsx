// [P4] NDS 模拟器页（play-nds/[saveFileId]；melonDS WebMelon 播放器）
import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { getSaveFileWithBytes } from "@/lib/data/saves";
import { requireUser } from "@/lib/actions/guard";
import { resolveGameId, isGbaVersion } from "@/lib/games";
import { NdsEmulatorPlayer } from "@/components/nds-player";

export default async function PlayNdsPage({
  params,
}: {
  params: Promise<{ locale: string; saveFileId: string }>;
}) {
  const { locale, saveFileId } = await params;
  setRequestLocale(locale);
  const userId = await requireUser();

  const save = await getSaveFileWithBytes(userId, saveFileId);
  if (!save) notFound();
  // NDS：世代 4-5 且版本在 NDS 映射内（排除 GBA 世代）
  const isNds = save.generation >= 4 && !isGbaVersion(save.gameVersion);
  const gameId = isNds ? resolveGameId(save.gameVersion) : null;
  if (!gameId) {
    return (
      <div className="space-y-6">
        <h1 className="text-center text-xl font-semibold">{save.filename} — NDS 模拟器</h1>
        <p className="text-center text-muted-foreground">该存档世代（Gen{save.generation}）暂不支持 NDS 模拟器。</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <h1 className="text-center text-xl font-semibold">{save.filename} — NDS 模拟器</h1>
      <NdsEmulatorPlayer
        romUrl={`/api/roms/${gameId}`}
        saveUrl={`/api/saves/${saveFileId}/download`}
        saveId={saveFileId}
      />
    </div>
  );
}
