"use client";

// [P4] Showdown 文本导入对话框（文本 → legalizeShowdown → 写入槽位）
import { useState } from "react";
import { useRouter } from "@/i18n/navigation";
import { importShowdownAction } from "@/app/actions/pokemon";
import { getSaveDetail } from "@/app/actions/saves";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AlertCircle, CheckCircle2 } from "lucide-react";

export function ShowdownImportDialog({
  open,
  onClose,
  saveId,
  defaultBoxIndex,
}: {
  open: boolean;
  onClose: () => void;
  saveId: string;
  defaultBoxIndex: number;
}) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [boxIndex, setBoxIndex] = useState(defaultBoxIndex);
  const [slotIndex, setSlotIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  const run = async () => {
    if (!text.trim()) return;
    setBusy(true);
    setMessage(null);
    try {
      // [P4] 覆盖保护：目标槽位已有宝可梦时自动改到该箱子首个空位，避免误覆盖
      const finalBox = boxIndex;
      let finalSlot = slotIndex;
      let note: string | null = null;
      try {
        const detail = (await getSaveDetail(saveId)) as {
          boxes?: Array<{ box_index: number; slots: Array<{ slot_index: number; is_empty: boolean }> }>;
        };
        const box = (detail.boxes ?? []).find((b) => b.box_index === boxIndex);
        const targetSlot = (box?.slots ?? []).find((s) => s.slot_index === slotIndex);
        if (box && targetSlot && !targetSlot.is_empty) {
          const empty = box.slots.find((s) => s.is_empty);
          if (!empty) {
            setMessage({ kind: "err", text: "该箱子没有空位" });
            return;
          }
          finalSlot = empty.slot_index;
          note = `槽位 #${slotIndex + 1} 已有宝可梦，已自动改写入空位 #${empty.slot_index + 1}`;
        }
      } catch {
        // 详情读取失败则按原槽位尝试（engine 自有校验）
      }
      const res = await importShowdownAction({ saveId, showdownText: text, boxIndex: finalBox, slotIndex: finalSlot });
      setMessage(
        res.success
          ? { kind: "ok", text: note ? `${note}。导入成功` : "导入成功" }
          : { kind: "err", text: res.error ?? "导入失败" },
      );
      if (res.success) {
        setText("");
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>导入 Showdown 文本</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <Textarea
            placeholder={"粘贴 Showdown 文本，如：\nCharizard (M) @ Leftovers\nAbility: Blaze\nLevel: 50\n..."}
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={8}
            className="font-mono text-xs"
          />
          <div className="flex items-center gap-3">
            <div className="space-y-1">
              <Label className="text-xs">目标箱子</Label>
              <Input type="number" min={0} max={31} value={boxIndex} onChange={(e) => setBoxIndex(Number(e.target.value))} className="w-24" />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">槽位</Label>
              <Input type="number" min={0} max={29} value={slotIndex} onChange={(e) => setSlotIndex(Number(e.target.value))} className="w-24" />
            </div>
            <Button className="ml-auto" onClick={run} disabled={busy || !text.trim()}>
              {busy ? "生成中..." : "导入"}
            </Button>
          </div>
          {message && (
            <p className={`flex items-center gap-1 text-sm ${message.kind === "ok" ? "text-success" : "text-destructive"}`}>
              {message.kind === "ok" ? <CheckCircle2 className="size-4" /> : <AlertCircle className="size-4" />}
              {message.text}
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
