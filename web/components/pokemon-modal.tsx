"use client";

// [P4] 宝可梦编辑弹窗（详情 + 合法性校验 + 进化 + Showdown 导出 + 自动修复）
import { useEffect, useState } from "react";
import Image from "next/image";
import { useRouter } from "@/i18n/navigation";
import { evolutionsAction, validatePkmAction, evolvePkmAction, autoFixPkmAction, exportShowdownAction } from "@/app/actions/pokemon";
import { extractFromSaveAction } from "@/app/actions/bank";
import { getSpriteUrl } from "@/lib/sprites";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PkmEditDialog } from "@/components/pkm-edit-dialog";
import { AlertCircle, CheckCircle2, Sparkles, GitBranch, FileText, Wrench, Database, Pencil } from "lucide-react";
import type { EditorPokemon } from "./save-editor";

interface EvolveOption {
  species: number;
  species_name?: string;
  method_label?: string;
  required_level?: number;
  form?: number;
}

export function PokemonModal({
  open,
  onClose,
  pokemon,
  saveId,
  boxIndex,
  slotIndex,
  isParty,
}: {
  open: boolean;
  onClose: () => void;
  pokemon: EditorPokemon | null;
  saveId: string;
  boxIndex: number;
  slotIndex: number;
  isParty: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<string | null>(null);
  const [valid, setValid] = useState<boolean | null>(null);
  const [evolveOptions, setEvolveOptions] = useState<EvolveOption[]>([]);
  const [targetSpecies, setTargetSpecies] = useState<string>("");
  const [showdown, setShowdown] = useState<string | null>(null);
  const [message, setMessage] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [editOpen, setEditOpen] = useState(false);

  const pkmB64 = (pokemon as { pkm_data_base64?: string } | null)?.pkm_data_base64;
  const stats = (pokemon as { calculated_stats?: number[] } | null)?.calculated_stats;

  useEffect(() => {
    if (!pkmB64) return;
    let cancelled = false;
    evolutionsAction(pkmB64)
      .then((d) => {
        if (!cancelled) setEvolveOptions((d as { options?: EvolveOption[] }).options ?? []);
      })
      .catch(() => {
        if (!cancelled) setEvolveOptions([]);
      });
    return () => {
      cancelled = true;
    };
  }, [pkmB64]);

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setMessage(null);
    try {
      await fn();
      router.refresh();
    } catch (e) {
      setMessage({ kind: "err", text: e instanceof Error ? e.message : "操作失败" });
    } finally {
      setBusy(false);
    }
  };

  if (!open || !pokemon) return null;

  const doValidate = () =>
    run(async () => {
      if (!pkmB64) throw new Error("缺少宝可梦数据");
      const r = (await validatePkmAction(pkmB64)) as { is_valid?: boolean; report?: string };
      setValid(r.is_valid ?? false);
      setReport(r.report ?? "（无详情）");
    });

  const doEvolve = () =>
    run(async () => {
      if (!pkmB64 || !targetSpecies) throw new Error("请选择进化目标");
      const res = await evolvePkmAction({
        saveId,
        pkmB64,
        boxIndex,
        slotIndex,
        isParty,
        targetSpecies: Number(targetSpecies),
      });
      if (!res.success) throw new Error(res.error ?? "进化失败");
      setMessage({ kind: "ok", text: `进化成功 → #${targetSpecies}` });
    });

  const doAutoFix = () =>
    run(async () => {
      if (!pkmB64) throw new Error("缺少宝可梦数据");
      const res = await autoFixPkmAction({ saveId, pkmB64, boxIndex, slotIndex, isParty });
      if (!res.success) {
        setMessage({ kind: "err", text: res.error ?? "修复失败" });
        return;
      }
      setMessage({ kind: "ok", text: `已修复：${((res.data as { appliedFixes?: string[] })?.appliedFixes ?? []).join("、") || "已合法"}` });
    });

  const doExport = () =>
    run(async () => {
      if (!pkmB64) throw new Error("缺少宝可梦数据");
      const text = await exportShowdownAction(pkmB64);
      setShowdown(text);
    });

  const doStoreToBank = () =>
    run(async () => {
      if (isParty) throw new Error("队伍成员请先移入箱子再存入银行");
      const res = await extractFromSaveAction({ saveId, slots: [{ boxIndex, slotIndex }] });
      if (!res.success) throw new Error(res.error ?? "存入银行失败");
      const moved = (res.data as { moved?: number } | undefined)?.moved ?? 0;
      setMessage({ kind: moved > 0 ? "ok" : "err", text: moved > 0 ? "已存入银行" : "槽位为空，未存入" });
    });

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <div className="relative h-10 w-10 shrink-0">
              <Image src={getSpriteUrl(pokemon.species ?? 0)} alt="" fill sizes="40px" className="object-contain" />
            </div>
            <span>
              {pokemon.species_name ?? `#${pokemon.species}`}
              {pokemon.nickname ? `「${pokemon.nickname}」` : ""}
              {pokemon.is_shiny ? " ✨" : ""}
            </span>
            <span className="text-sm font-normal text-muted-foreground">
              Lv.{pokemon.level ?? "?"} · {pokemon.nature_name ?? "?"}
            </span>
          </DialogTitle>
        </DialogHeader>

        <div className="grid gap-4 sm:grid-cols-2">
          {/* 基础属性 */}
          <div className="rounded-md border p-3 text-sm">
            <h4 className="mb-2 font-medium">属性</h4>
            <dl className="grid grid-cols-2 gap-1 text-xs">
              <dt className="text-muted-foreground">特性</dt>
              <dd>{pokemon.ability_name ?? "—"}</dd>
              <dt className="text-muted-foreground">性别</dt>
              <dd>{pokemon.gender === 0 ? "♂" : pokemon.gender === 1 ? "♀" : "—"}</dd>
              <dt className="text-muted-foreground">携带道具</dt>
              <dd>{pokemon.held_item_name ?? "—"}</dd>
              <dt className="text-muted-foreground">精灵球</dt>
              <dd>{pokemon.ball_name ?? "—"}</dd>
              <dt className="text-muted-foreground">形态</dt>
              <dd>{pokemon.form_name ?? "—"}</dd>
              <dt className="text-muted-foreground">蛋</dt>
              <dd>{pokemon.is_egg ? "是" : "否"}</dd>
            </dl>
          </div>

          {/* 能力值 */}
          <div className="rounded-md border p-3 text-sm">
            <h4 className="mb-2 font-medium">能力值</h4>
            <dl className="grid grid-cols-2 gap-1 text-xs">
              {(["HP", "攻击", "防御", "特攻", "特防", "速度"] as const).map((name, i) => (
                <div key={name} className="contents">
                  <dt className="text-muted-foreground">{name}</dt>
                  <dd>{stats ? stats[i] ?? "—" : "—"}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>

        {/* 操作区 */}
        <div className="flex flex-wrap gap-2 border-t pt-3">
          <Button size="sm" disabled={busy || !pkmB64} onClick={() => setEditOpen(true)}>
            <Pencil className="size-4" />
            编辑
          </Button>
          <Button size="sm" variant="outline" disabled={busy || !pkmB64} onClick={doValidate}>
            <CheckCircle2 className="size-4" />
            校验合法性
          </Button>
          <Button size="sm" variant="outline" disabled={busy || !pkmB64} onClick={doAutoFix}>
            <Wrench className="size-4" />
            自动修复
          </Button>
          <div className="flex items-center gap-1">
            <Select value={targetSpecies} onValueChange={setTargetSpecies}>
              <SelectTrigger className="w-44" disabled={evolveOptions.length === 0}>
                <SelectValue placeholder={evolveOptions.length ? "选择进化目标" : "无进化路径"} />
              </SelectTrigger>
              <SelectContent>
                {evolveOptions.map((o) => (
                  <SelectItem key={`${o.species}-${o.form ?? 0}`} value={String(o.species)}>
                    {o.species_name ?? `#${o.species}`}（{o.method_label ?? "?"}）
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button size="sm" variant="outline" disabled={busy || !targetSpecies} onClick={doEvolve}>
              <GitBranch className="size-4" />
              进化
            </Button>
          </div>
          <Button size="sm" variant="outline" disabled={busy || !pkmB64} onClick={doExport}>
            <FileText className="size-4" />
            导出
          </Button>
          <Button size="sm" variant="outline" disabled={busy || !pkmB64 || isParty} onClick={doStoreToBank}>
            <Database className="size-4" />
            存入银行
          </Button>
        </div>

        {/* 结果区 */}
        {(valid !== null || report) && (
          <div
            className={`rounded-md border p-3 text-xs whitespace-pre-wrap ${
              valid ? "border-success bg-success/10 text-success" : "border-warning bg-warning/10 text-warning"
            }`}
          >
            <p className="mb-1 font-medium">{valid ? "✅ 合法" : "⚠️ 非法"}</p>
            {report}
          </div>
        )}
        {showdown && (
          <pre className="max-h-40 overflow-auto rounded-md border bg-muted p-3 text-xs">{showdown}</pre>
        )}
        {message && (
          <p className={`flex items-center gap-1 text-sm ${message.kind === "ok" ? "text-success" : "text-destructive"}`}>
            {message.kind === "ok" ? <CheckCircle2 className="size-4" /> : <AlertCircle className="size-4" />}
            {message.text}
          </p>
        )}
        {busy && (
          <p className="flex items-center gap-1 text-sm text-muted-foreground">
            <Sparkles className="size-4 animate-pulse" />
            处理中...
          </p>
        )}
        {editOpen && pkmB64 && (
          <PkmEditDialog
            key={pkmB64}
            onClose={() => setEditOpen(false)}
            pokemon={pokemon}
            saveId={saveId}
            boxIndex={boxIndex}
            slotIndex={slotIndex}
            isParty={isParty}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
