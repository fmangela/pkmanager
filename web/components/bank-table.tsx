"use client";

// [P4] 银行列表客户端组件（选择 + 批量删除/导出）
import { useState } from "react";
import { useRouter } from "@/i18n/navigation";
import { deleteBankAction, exportBankAction, moveToSaveAction } from "@/app/actions/bank";
import { listSaves, getSaveDetail } from "@/app/actions/saves";
import type { BankListRow } from "./bank-page-types";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogClose } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Trash2, Download, FolderInput } from "lucide-react";

export function BankTable({ rows }: { rows: BankListRow[] }) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [moveRow, setMoveRow] = useState<BankListRow | null>(null);
  const router = useRouter();

  const toggle = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
  };
  const toggleAll = () => {
    setSelected(selected.size === rows.length ? new Set() : new Set(rows.map((r) => r.id)));
  };

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    const res = await fn();
    setBusy(false);
    if (res && typeof res === "object" && "success" in res && !(res as { success: boolean }).success) {
      // 由调用处处理失败提示
    }
    setSelected(new Set());
    router.refresh();
  };

  const doExport = async () => {
    if (selected.size === 0) return;
    setBusy(true);
    const res = await exportBankAction([...selected]);
    setBusy(false);
    if (res.success) {
      const text = (res.data as { text?: string } | undefined)?.text ?? "";
      if (text) downloadText(text, "bank-showdown.txt");
      setSelected(new Set());
      router.refresh();
    }
  };

  return (
    <div className="space-y-3">
      {selected.size > 0 && (
        <div className="flex items-center gap-2">
          <Button
            variant="destructive"
            size="sm"
            disabled={busy}
            onClick={() => run(() => deleteBankAction([...selected]))}
          >
            <Trash2 className="size-4" />
            删除所选（{selected.size}）
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={doExport}
          >
            <Download className="size-4" />
            导出所选
          </Button>
        </div>
      )}
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-10">
              <Checkbox
                checked={selected.size === rows.length && rows.length > 0}
                onCheckedChange={toggleAll}
              />
            </TableHead>
            <TableHead>物种</TableHead>
            <TableHead>昵称</TableHead>
            <TableHead>Lv</TableHead>
            <TableHead>性格</TableHead>
            <TableHead>特性</TableHead>
            <TableHead>世代</TableHead>
            <TableHead>状态</TableHead>
            <TableHead className="text-right">操作</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r.id}>
              <TableCell>
                <Checkbox checked={selected.has(r.id)} onCheckedChange={() => toggle(r.id)} />
              </TableCell>
              <TableCell className="font-medium">
                {r.isShiny ? "✨ " : ""}
                {r.speciesName}
              </TableCell>
              <TableCell>{r.nickname ?? "—"}</TableCell>
              <TableCell>{r.level}</TableCell>
              <TableCell>{r.natureName ?? "—"}</TableCell>
              <TableCell>{r.abilityName ?? "—"}</TableCell>
              <TableCell>Gen{r.generation}</TableCell>
              <TableCell>{r.isEgg ? "蛋" : r.isValid ? "合法" : "非法"}</TableCell>
              <TableCell className="text-right">
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={busy}
                  title="移入存档"
                  onClick={() => setMoveRow(r)}
                >
                  <FolderInput className="size-4" />
                  移入
                </Button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {moveRow && (
        <MoveToSaveDialog
          row={moveRow}
          open={!!moveRow}
          onOpenChange={(o) => !o && setMoveRow(null)}
        />
      )}
    </div>
  );
}

// ── 移入存档对话框（bank→save；选存档→自动找首个空位→确认）────────────
function MoveToSaveDialog({
  row,
  open,
  onOpenChange,
}: {
  row: BankListRow;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [saves, setSaves] = useState<Array<{ id: string; filename: string; generation: number; trainerName: string | null }> | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [saveId, setSaveId] = useState<string>("");
  const [target, setTarget] = useState<{ boxIndex: number; slotIndex: number; boxName?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const loadSaves = async () => {
    setLoadErr(null);
    setSaves(null);
    try {
      const data = await listSaves();
      setSaves(data);
    } catch (e) {
      setLoadErr(e instanceof Error ? e.message : "读取存档列表失败");
      setSaves([]);
    }
  };

  const findTarget = async (id: string) => {
    setSaveId(id);
    setTarget(null);
    setMessage(null);
    try {
      const detail = (await getSaveDetail(id)) as { boxes?: Array<{ box_index: number; box_name: string; slots: Array<{ slot_index: number; is_empty: boolean }> }> };
      for (const box of detail.boxes ?? []) {
        for (const slot of box.slots) {
          if (slot.is_empty) {
            setTarget({ boxIndex: box.box_index, slotIndex: slot.slot_index, boxName: box.box_name });
            return;
          }
        }
      }
      setMessage("该存档没有空位");
    } catch {
      setMessage("读取存档详情失败");
    }
  };

  const doMove = async () => {
    if (!target) return;
    setBusy(true);
    setMessage(null);
    const res = await moveToSaveAction({
      bankId: row.id,
      saveId,
      targetBoxIndex: target.boxIndex,
      targetSlotIndex: target.slotIndex,
    });
    setBusy(false);
    if (!res.success) {
      setMessage(res.error ?? "移入失败");
      return;
    }
    onOpenChange(false);
    router.refresh();
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) {
          onOpenChange(false);
          setTarget(null);
          setSaveId("");
          setMessage(null);
        }
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>
            移入存档：{row.nickname ?? row.speciesName} Lv.{row.level}
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-3 text-sm">
          {saves === null && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">选择目标存档</span>
              <Button size="sm" variant="outline" onClick={loadSaves}>
                加载存档列表
              </Button>
            </div>
          )}
          {saves !== null && (
            <Select value={saveId} onValueChange={findTarget}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="选择目标存档" />
              </SelectTrigger>
              <SelectContent>
                {saves.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.filename}（Gen{s.generation}
                    {s.trainerName ? ` · ${s.trainerName}` : ""}）
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          {loadErr && <p className="text-destructive">{loadErr}</p>}
          {target && (
            <p className="text-success">
              将写入 {target.boxName ?? `盒子${target.boxIndex + 1}`} 槽位 #{target.slotIndex + 1}（空位）
            </p>
          )}
          {message && <p className="text-destructive">{message}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
              取消
            </Button>
            <Button type="button" size="sm" disabled={busy || !target} onClick={doMove}>
              {busy ? "移入中..." : "确认移入"}
            </Button>
            <DialogClose asChild>
              <Button type="button" variant="ghost" size="sm">
                关闭
              </Button>
            </DialogClose>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// [P4] 客户端触发文本下载（Blob + 临时链接）
function downloadText(content: string, filename: string) {
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
