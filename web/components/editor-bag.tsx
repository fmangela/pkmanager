"use client";

// [P4] 背包编辑 tab（读取 get_bag → 口袋表格 → 修改数量 → save_bag）
import { useCallback, useEffect, useState } from "react";
import { getBagAction, saveBagAction } from "@/app/actions/editor";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AlertCircle, CheckCircle2 } from "lucide-react";

interface BagItem {
  index: number;
  count: number;
  is_favorite?: boolean | null;
  is_new?: boolean | null;
  is_free_space?: boolean | null;
}
interface Pouch {
  type: string;
  max_count: number;
  items: BagItem[];
}
interface BagState {
  capability?: { max_item_id?: number } | null;
  pouches: Pouch[];
}

export function BagTab({ saveId }: { saveId: string }) {
  const [bag, setBag] = useState<BagState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getBagAction(saveId)
      .then((res) => {
        if (!res.success) throw new Error(res.error ?? "读取背包失败");
        setBag(res.data as unknown as BagState);
      })
      .catch((e) => setError(e.message));
  }, [saveId]);

  const setCount = useCallback((pouchType: string, slotPos: number, count: number) => {
    setBag((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        pouches: prev.pouches.map((p) =>
          p.type === pouchType
            ? { ...p, items: p.items.map((it, i) => (i === slotPos ? { ...it, count } : it)) }
            : p,
        ),
      };
    });
    setSaved(false);
  }, []);

  const save = async () => {
    if (!bag) return;
    setBusy(true);
    setError(null);
    const res = await saveBagAction({ saveId, bag });
    setBusy(false);
    if (res.success) setSaved(true);
    else setError(res.error ?? "保存失败");
  };

  if (error && !bag) return <p className="text-sm text-destructive">{error}</p>;
  if (!bag) return <p className="text-sm text-muted-foreground">加载中...</p>;

  const totalItems = bag.pouches.reduce((n, p) => n + p.items.filter((i) => !i.is_free_space && i.count > 0).length, 0);

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <span className="text-sm text-muted-foreground">
          {bag.pouches.length} 口袋 / {totalItems} 道具（上限 #{bag.capability?.max_item_id ?? "?"}）
        </span>
        <Button onClick={save} disabled={busy} size="sm">
          {busy ? "保存中..." : "保存背包"}
        </Button>
        {saved && (
          <span className="flex items-center gap-1 text-sm text-success">
            <CheckCircle2 className="size-4" />
            已保存
          </span>
        )}
        {error && (
          <span className="flex items-center gap-1 text-sm text-destructive">
            <AlertCircle className="size-4" />
            {error}
          </span>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {bag.pouches.map((pouch) => (
          <div key={pouch.type} className="rounded-md border">
            <div className="border-b px-3 py-2 text-sm font-medium">
              {pouch.type}（最多 {pouch.max_count}）
            </div>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-16">#</TableHead>
                  <TableHead>数量</TableHead>
                  <TableHead>标记</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(() => {
                  // [P4] BL-6 修复：DTO 为全槽位列表（index 0 = 空格），仅展示占用槽（index!=0），
                  // 行 key / 更新一律按槽位位置（保存仍回传全量列表，位置语义不变，勿改）
                  const rows = pouch.items
                    .map((item, pos) => ({ item, pos }))
                    .filter((r) => r.item.index !== 0);
                  if (rows.length === 0) {
                    return (
                      <TableRow>
                        <TableCell colSpan={3} className="py-6 text-center text-muted-foreground">
                          空口袋
                        </TableCell>
                      </TableRow>
                    );
                  }
                  return rows.map(({ item, pos }) => (
                    <TableRow key={pos}>
                      <TableCell className="font-mono text-xs">{item.index}</TableCell>
                      <TableCell className="w-24">
                        <Input
                          type="number"
                          min={0}
                          max={pouch.max_count}
                          value={item.count}
                          onChange={(e) => setCount(pouch.type, pos, Math.max(0, Number(e.target.value)))}
                        />
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {item.is_favorite ? "❤ " : ""}
                        {item.is_new ? "新" : ""}
                        {item.is_free_space ? "空位" : ""}
                      </TableCell>
                    </TableRow>
                  ));
                })()}
              </TableBody>
            </Table>
          </div>
        ))}
      </div>
    </div>
  );
}
