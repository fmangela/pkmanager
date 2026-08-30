"use client";

// [P4] 世代工具 tab（读取 get_gen_tools → capability 驱动面板 → save_gen_tools 保存）
import { useCallback, useEffect, useState } from "react";
import { getGenToolsAction, saveGenToolsAction } from "@/app/actions/editor";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AlertCircle, CheckCircle2 } from "lucide-react";

interface GenToolsState {
  capability?: Record<string, boolean> | null;
  zygarde?: { collected_count?: number; total_count?: number } | null;
  festa?: { coin_count?: number; max_coins?: number; rank?: number } | null;
  pelago?: { bean_count?: number; bean_max?: number } | null;
  totem_stamps?: { collected_count?: number; total_count?: number } | null;
  rotom_dex?: { friendship?: number; nickname?: string } | null;
  [k: string]: unknown;
}

export function GenToolsTab({ saveId }: { saveId: string }) {
  const [gt, setGt] = useState<GenToolsState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getGenToolsAction(saveId)
      .then((res) => {
        if (!res.success) throw new Error(res.error ?? "读取世代工具失败");
        setGt(res.data as unknown as GenToolsState);
      })
      .catch((e) => setError(e.message));
  }, [saveId]);

  const set = useCallback((k: keyof GenToolsState, v: unknown) => {
    setGt((prev) => (prev ? { ...prev, [k]: v } : prev));
    setSaved(false);
  }, []);

  const save = async () => {
    if (!gt) return;
    setBusy(true);
    setError(null);
    const res = await saveGenToolsAction({ saveId, genTools: gt });
    setBusy(false);
    if (res.success) setSaved(true);
    else setError(res.error ?? "保存失败");
  };

  if (error && !gt) return <p className="text-sm text-destructive">{error}</p>;
  if (!gt) return <p className="text-sm text-muted-foreground">加载中...</p>;

  const cap = gt.capability ?? {};
  const sections: Array<{ title: string; show: boolean; node: React.ReactNode }> = [
    {
      title: "Zygarde 细胞",
      show: !!cap.has_zygarde_cells,
      node: (
        <div className="flex items-center gap-3">
          <Input
            type="number"
            min={0}
            max={gt.zygarde?.total_count ?? 100}
            value={gt.zygarde?.collected_count ?? 0}
            onChange={(e) => set("zygarde", { ...gt.zygarde, collected_count: Number(e.target.value) })}
            className="w-28"
          />
          <span className="text-sm text-muted-foreground">
            已收集 {gt.zygarde?.collected_count ?? 0} / {gt.zygarde?.total_count ?? 100}
          </span>
        </div>
      ),
    },
    {
      title: "究极空间节日",
      show: !!cap.has_festa,
      node: (
        <div className="flex items-center gap-3">
          <Input
            type="number"
            min={0}
            max={gt.festa?.max_coins ?? 9}
            value={gt.festa?.coin_count ?? 0}
            onChange={(e) => set("festa", { ...gt.festa, coin_count: Number(e.target.value) })}
            className="w-28"
          />
          <span className="text-sm text-muted-foreground">硬币（最高 {gt.festa?.max_coins ?? 9}）</span>
        </div>
      ),
    },
    {
      title: "宝可度假地",
      show: !!cap.has_pelago,
      node: (
        <div className="flex items-center gap-3">
          <Input
            type="number"
            min={0}
            max={gt.pelago?.bean_max ?? 999}
            value={gt.pelago?.bean_count ?? 0}
            onChange={(e) => set("pelago", { ...gt.pelago, bean_count: Number(e.target.value) })}
            className="w-28"
          />
          <span className="text-sm text-muted-foreground">豆子（最高 {gt.pelago?.bean_max ?? 999}）</span>
        </div>
      ),
    },
    {
      title: "霸主贴纸",
      show: !!cap.has_totem_stamps,
      node: (
        <div className="flex items-center gap-3">
          <Input
            type="number"
            min={0}
            max={gt.totem_stamps?.total_count ?? 100}
            value={gt.totem_stamps?.collected_count ?? 0}
            onChange={(e) => set("totem_stamps", { ...gt.totem_stamps, collected_count: Number(e.target.value) })}
            className="w-28"
          />
          <span className="text-sm text-muted-foreground">
            贴纸 {gt.totem_stamps?.collected_count ?? 0} / {gt.totem_stamps?.total_count ?? 100}
          </span>
        </div>
      ),
    },
    {
      title: "洛托姆图鉴",
      show: !!cap.has_rotom_dex,
      node: (
        <div className="flex items-center gap-3">
          <Input
            type="number"
            min={0}
            max={9999}
            value={gt.rotom_dex?.friendship ?? 0}
            onChange={(e) => set("rotom_dex", { ...gt.rotom_dex, friendship: Number(e.target.value) })}
            className="w-28"
          />
          <span className="text-sm text-muted-foreground">亲密度</span>
        </div>
      ),
    },
  ];

  return (
    <div className="max-w-2xl space-y-4">
      {sections.some((s) => s.show) ? (
        sections
          .filter((s) => s.show)
          .map((s) => (
            <div key={s.title} className="rounded-md border p-4">
              <h3 className="mb-3 text-sm font-medium">{s.title}</h3>
              {s.node}
            </div>
          ))
      ) : (
        <p className="text-sm text-muted-foreground">该存档世代不支持世代工具（capability 无可用项）</p>
      )}

      <div className="flex items-center gap-3">
        <Button onClick={save} disabled={busy}>
          {busy ? "保存中..." : "保存修改"}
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
    </div>
  );
}
