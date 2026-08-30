"use client";

// [P4] 存档行操作（启动模拟器/下载/删除——带确认）
import { useState } from "react";
import { useRouter } from "@/i18n/navigation";
import { Link } from "@/i18n/navigation";
import { deleteSaveAction } from "@/app/actions/saves";
import { Button } from "@/components/ui/button";
import { Trash2, Download, Play } from "lucide-react";

export function SaveRowActions({ id, filename }: { id: string; filename: string }) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  return (
    <div className="flex items-center justify-end gap-2">
      <Link
        href={`/play/${id}`}
        title="GBA 模拟器"
        className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-accent-foreground"
      >
        <Play className="size-4" />
      </Link>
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
