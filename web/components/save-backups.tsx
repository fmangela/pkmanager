"use client";

// [P4] 存档备份/恢复（BL-7：补上备份 UI 入口；复用 app/actions/saves 的 create/list/restore + shadcn Dialog/Button）
import { useCallback, useState } from "react";
import { useRouter } from "@/i18n/navigation";
import { createBackupAction, listBackupsAction, restoreBackupAction } from "@/app/actions/saves";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogClose } from "@/components/ui/dialog";
import { History, Archive } from "lucide-react";

interface BackupRow {
  id: string;
  label: string | null;
  createdAt: string;
}

export function SaveBackups({ saveId }: { saveId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [rows, setRows] = useState<BackupRow[]>([]);
  const [message, setMessage] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [restoreId, setRestoreId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await listBackupsAction(saveId);
    if (res.success) setRows((res.data as BackupRow[]) ?? []);
  }, [saveId]);

  const openList = () => {
    setOpen(true);
    setMessage(null);
    void load();
  };

  const create = async () => {
    setBusy(true);
    setMessage(null);
    const res = await createBackupAction(saveId);
    setBusy(false);
    if (res.success) {
      setMessage({ kind: "ok", text: "备份已创建" });
      await load();
    } else {
      setMessage({ kind: "err", text: res.error ?? "创建备份失败" });
    }
  };

  const restore = async (backupId: string) => {
    setBusy(true);
    setMessage(null);
    const res = await restoreBackupAction(saveId, backupId);
    setBusy(false);
    setRestoreId(null);
    if (res.success) {
      setMessage({ kind: "ok", text: "已从备份恢复，页面已刷新" });
      router.refresh();
    } else {
      setMessage({ kind: "err", text: res.error ?? "恢复失败" });
    }
  };

  return (
    <>
      <div className="flex items-center gap-2">
        <Button type="button" size="sm" variant="outline" disabled={busy} onClick={create}>
          <Archive className="size-4" />
          {busy ? "处理中..." : "创建备份"}
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={openList}>
          <History className="size-4" />
          备份记录
        </Button>
        {message && (
          <span className={`text-xs ${message.kind === "ok" ? "text-success" : "text-destructive"}`}>
            {message.text}
          </span>
        )}
      </div>

      <Dialog open={open} onOpenChange={(o) => !o && setOpen(false)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>备份记录（最近 5 条）</DialogTitle>
          </DialogHeader>
          <div className="space-y-2">
            {rows.length === 0 && <p className="text-sm text-muted-foreground">暂无备份，可先点击「创建备份」。</p>}
            {rows.map((b) => (
              <div key={b.id} className="flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm">
                <div className="min-w-0">
                  <p className="truncate font-medium">{b.label ?? "备份"}</p>
                  <p className="text-xs text-muted-foreground">{new Date(b.createdAt).toLocaleString()}</p>
                </div>
                {restoreId === b.id ? (
                  <div className="flex shrink-0 items-center gap-1">
                    <Button size="sm" variant="destructive" disabled={busy} onClick={() => restore(b.id)}>
                      确认
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setRestoreId(null)}>
                      取消
                    </Button>
                  </div>
                ) : (
                  <Button size="sm" variant="outline" disabled={busy} onClick={() => setRestoreId(b.id)}>
                    恢复
                  </Button>
                )}
              </div>
            ))}
          </div>
          <DialogClose asChild>
            <Button type="button" variant="outline" className="mt-2 w-full">
              关闭
            </Button>
          </DialogClose>
        </DialogContent>
      </Dialog>
    </>
  );
}
