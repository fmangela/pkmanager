"use client";

// [P4] 存档行操作（启动模拟器/下载/删除——带确认）
import { useState } from "react";
import { useRouter } from "@/i18n/navigation";
import { Link } from "@/i18n/navigation";
import { deleteSaveAction } from "@/app/actions/saves";
import { resolveGameId, isGbaVersion } from "@/lib/games";
import { Button } from "@/components/ui/button";
import { Trash2, Download, Play, MonitorPlay } from "lucide-react";

export function SaveRowActions({
  id,
  filename,
  generation,
  gameVersion,
}: {
  id: string;
  filename: string;
  generation?: number | null;
  gameVersion?: number | null;
}) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  // [P4] 按世代路由模拟器入口（老逻辑：GBA → /play；NDS → /play-nds；3DS+ 无网页模拟器则禁用）
  const isGba = isGbaVersion(gameVersion);
  const gameId = resolveGameId(gameVersion);
  const playable = gameId != null && generation != null && generation >= 3;
  const playRoute = playable ? (isGba ? `/play/${id}` : `/play-nds/${id}`) : null;
  const playLabel = !playable ? "该世代暂无网页模拟器" : isGba ? "GBA 模拟器" : "NDS 模拟器";

  return (
    <div className="flex items-center justify-end gap-2">
      {playRoute ? (
        <Link
          href={playRoute}
          title={playLabel}
          className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-accent-foreground"
        >
          {isGba ? <Play className="size-4" /> : <MonitorPlay className="size-4" />}
        </Link>
      ) : (
        <span
          title={playLabel}
          className="inline-flex h-8 w-8 cursor-not-allowed items-center justify-center rounded-md text-muted-foreground/40"
        >
          <Play className="size-4" />
        </span>
      )}
      <a
        href={`/api/saves/${id}/download`}
        title={filename}
        className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-accent-foreground"
      >
        <Download className="size-4" />
      </a>
      {confirming ? (
        <>
          <Button
            variant="destructive"
            size="sm"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              const res = await deleteSaveAction(id);
              setBusy(false);
              if (res.success) {
                setConfirming(false);
                router.refresh();
              }
            }}
          >
            确认
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setConfirming(false)}>
            取消
          </Button>
        </>
      ) : (
        <Button variant="ghost" size="sm" onClick={() => setConfirming(true)}>
          <Trash2 className="size-4" />
        </Button>
      )}
    </div>
  );
}
