"use client";

// [P4] 图鉴编辑 tab（读取 get_pokedex → 单条 seen/caught 切换（持久化 save_pokedex）+ 批量操作）
import { useEffect, useState } from "react";
import { useRouter } from "@/i18n/navigation";
import { getPokedexAction, savePokedexAction, batchPokedexAction } from "@/app/actions/editor";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AlertCircle, CheckCircle2 } from "lucide-react";
import { cn } from "@/lib/utils";

interface PokedexEntry {
  species: number;
  seen: boolean;
  caught: boolean;
  [k: string]: unknown;
}
interface PokedexState {
  total_species?: number;
  seen_count?: number;
  caught_count?: number;
  entries?: PokedexEntry[];
  [k: string]: unknown;
}

export function PokedexTab({ saveId }: { saveId: string }) {
  const [dex, setDex] = useState<PokedexState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");
  const [dirty, setDirty] = useState(false);
  const [saved, setSaved] = useState(false);
  const router = useRouter();

  useEffect(() => {
    getPokedexAction(saveId)
      .then((res) => {
        if (!res.success) throw new Error(res.error ?? "读取图鉴失败");
        setDex(res.data as unknown as PokedexState);
      })
      .catch((e) => setError(e.message));
  }, [saveId]);

  // 单条切换：cycle none → seen → caught → none；caught 隐含 seen
  const toggleEntry = (species: number, mode: "seen" | "caught") => {
    setDex((prev) => {
      if (!prev?.entries) return prev;
      const entries = prev.entries.map((e) => {
        if (e.species !== species) return e;
        if (mode === "caught") {
          return { ...e, caught: !e.caught, seen: !e.caught ? true : e.seen };
        }
        return { ...e, seen: !e.seen, caught: e.caught && !e.seen ? false : e.caught };
      });
      return { ...prev, entries };
    });
    setDirty(true);
    setSaved(false);
  };

  const persist = async () => {
    if (!dex) return;
    setBusy(true);
    setError(null);
    const res = await savePokedexAction({ saveId, pokedex: dex });
    setBusy(false);
    if (res.success) {
      setDirty(false);
      setSaved(true);
      router.refresh();
    } else {
      setError(res.error ?? "保存失败");
    }
  };

  const batch = async (action: "seenAll" | "caughtAll" | "clearAll") => {
    setBusy(true);
    setError(null);
    const res = await batchPokedexAction(saveId, action);
    setBusy(false);
    if (res.success) router.refresh();
    else setError(res.error ?? "操作失败");
  };

  const entries = (dex?.entries ?? []).filter((e) => {
    if (!search) return true;
    return String(e.species).includes(search) || String(e.species).padStart(3, "0").includes(search);
  });

  if (error && !dex) return <p className="text-sm text-destructive">{error}</p>;
  if (!dex) return <p className="text-sm text-muted-foreground">加载中...</p>;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-sm text-muted-foreground">
          已见 {dex.seen_count ?? 0} / 捕获 {dex.caught_count ?? 0} / 总数 {dex.total_species ?? "?"}
        </span>
        <div className="ml-auto flex gap-2">
          <Button size="sm" variant="outline" disabled={busy} onClick={() => batch("seenAll")}>
            全部标记已见
          </Button>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => batch("caughtAll")}>
            全部标记捕获
          </Button>
          <Button size="sm" variant="destructive" disabled={busy} onClick={() => batch("clearAll")}>
            全部清零
          </Button>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <Input placeholder="按物种 ID 搜索（如 150）" value={search} onChange={(e) => setSearch(e.target.value)} className="max-w-56" />
        <Button size="sm" disabled={busy || !dirty} onClick={persist}>
          {busy ? "保存中..." : "保存图鉴"}
        </Button>
        {dirty && <span className="text-xs text-warning">有未保存修改</span>}
        {saved && (
          <span className="flex items-center gap-1 text-sm text-success">
            <CheckCircle2 className="size-4" />
            已保存
          </span>
        )}
        <span className="text-xs text-muted-foreground">点击条目切换 已见/捕获（捕获隐含已见）</span>
      </div>

      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8">
        {entries.map((e) => (
          <button
            key={e.species}
            type="button"
            onClick={() => toggleEntry(e.species, e.caught ? "seen" : "caught")}
            title={`#${e.species}：点击切换`}
            className={cn(
              "flex items-center justify-between rounded-md border px-2 py-1.5 text-xs transition-colors hover:border-primary",
              e.caught ? "border-success bg-success/10" : e.seen ? "border-info bg-info/10" : "bg-muted/40",
            )}
          >
            <span className="font-mono">#{e.species}</span>
            <span className="flex gap-1">
              <span title="已见" className={cn(e.seen ? "opacity-100" : "opacity-20")}>👁</span>
              <span title="捕获" className={cn(e.caught ? "opacity-100" : "opacity-20")}>✓</span>
            </span>
          </button>
        ))}
        {entries.length === 0 && (
          <p className="col-span-full py-8 text-center text-sm text-muted-foreground">无匹配物种</p>
        )}
      </div>

      {error && (
        <p className="flex items-center gap-1 text-sm text-destructive">
          <AlertCircle className="size-4" />
          {error}
        </p>
      )}
    </div>
  );
}
