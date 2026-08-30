"use client";

// [P4] 银行列表客户端组件（选择 + 批量删除/导出）
import { useState } from "react";
import { useRouter } from "@/i18n/navigation";
import { deleteBankAction, exportBankAction } from "@/app/actions/bank";
import type { BankListRow } from "./bank-page-types";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Trash2, Download } from "lucide-react";

export function BankTable({ rows }: { rows: BankListRow[] }) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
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
            onClick={() => run(() => exportBankAction([...selected]))}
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
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
