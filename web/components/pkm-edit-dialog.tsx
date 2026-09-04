"use client";

// [P4] 组合封装：宝可梦深编辑对话框（分 tab：基本信息/招式 已实现；能力值/相遇/训练家/世代专属 陆续补齐）
// 由父组件按需挂载（keyed），故表单状态用惰性初值、无 effect 回填
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { savePkmEditsAction } from "@/app/actions/pokemon";
import { getCatalogAction } from "@/app/actions/catalog";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CheckCircle2, AlertCircle, Save } from "lucide-react";
import type { EditorPokemon } from "./save-editor";

interface CatalogEntry { id: number; name: string }
interface Pk {
  [k: string]: unknown;
  species?: number;
  species_name?: string | null;
  nickname?: string | null;
  gender?: number;
  nature?: number;
  nature_name?: string | null;
  ability?: number;
  ability_slot?: number;
  is_shiny?: boolean;
  is_egg?: boolean;
  level?: number;
  held_item?: number;
  ball?: number;
  ball_name?: string | null;
  exp?: number;
  i_vs?: number[];
  e_vs?: number[];
  base_stats?: number[];
  calculated_stats?: number[];
  moves?: { move_id: number; move_name?: string }[];
}

export function PkmEditDialog({
  onClose, pokemon, saveId, boxIndex, slotIndex, isParty,
}: {
  onClose: () => void;
  pokemon: EditorPokemon;
  saveId: string;
  boxIndex: number;
  slotIndex: number;
  isParty: boolean;
}) {
  const router = useRouter();
  const p = pokemon as Pk;
  const pkmB64 = (pokemon as { pkm_data_base64?: string }).pkm_data_base64;
  const curMoves = (p.moves ?? []).slice(0, 4).map((m) => m.move_id ?? 0);
  const pad4 = (a: number[]) => [...a, ...Array(Math.max(0, 4 - a.length)).fill(0)].slice(0, 4);
  const pad6 = (a: number[]) => [...a, ...Array(Math.max(0, 6 - a.length)).fill(0)].slice(0, 6);
  const STAT_NAMES = ["HP", "攻击", "防御", "特攻", "特防", "速度"];

  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [natures, setNatures] = useState<CatalogEntry[]>([]);
  const [abilities, setAbilities] = useState<CatalogEntry[]>([]);
  const [moves, setMoves] = useState<CatalogEntry[]>([]);
  const [balls, setBalls] = useState<CatalogEntry[]>([]);
  const [loadErr, setLoadErr] = useState(false);

  // 表单状态（惰性初值自 DTO 回填）
  const [nickname, setNickname] = useState(p.nickname ?? "");
  const [level, setLevel] = useState(String(p.level ?? 1));
  const [gender, setGender] = useState(String(p.gender ?? 0));
  const [nature, setNature] = useState(String(p.nature ?? 0));
  const [ability, setAbility] = useState(String(p.ability ?? 0));
  const [abilitySlot, setAbilitySlot] = useState(String(p.ability_slot ?? 1));
  const [heldItem, setHeldItem] = useState(String(p.held_item ?? 0));
  const [ball, setBall] = useState(String(p.ball ?? 4));
  const [shiny, setShiny] = useState(!!p.is_shiny);
  const [isEgg, setIsEgg] = useState(!!p.is_egg);
  const [exp, setExp] = useState(String(p.exp ?? 0));
  const [moveIds, setMoveIds] = useState<string[]>(pad4(curMoves).map(String));
  const [ivs, setIvs] = useState<string[]>(pad6(p.i_vs ?? []).map(String));
  const [evs, setEvs] = useState<string[]>(pad6(p.e_vs ?? []).map(String));

  useEffect(() => {
    void getCatalogAction("natures", "zh-Hans").then(setNatures).catch(() => setLoadErr(true));
    void getCatalogAction("abilities", "zh-Hans").then(setAbilities).catch(() => setLoadErr(true));
    void getCatalogAction("moves", "zh-Hans").then(setMoves).catch(() => setLoadErr(true));
    void getCatalogAction("items", "zh-Hans")
      .then((items) => setBalls(items.filter((i) => i.id >= 1 && i.id <= 26)))
      .catch(() => setLoadErr(true));
  }, []);

  const natureName = useMemo(() => natures.find((n) => String(n.id) === nature)?.name ?? p.nature_name ?? "—", [natures, nature, p]);
  const ballName = useMemo(() => balls.find((b) => String(b.id) === ball)?.name ?? p.ball_name ?? "—", [balls, ball, p]);
  const abilityName = useMemo(() => abilities.find((a) => String(a.id) === ability)?.name ?? "", [abilities, ability]);
  const moveName = (i: number) =>
    moves.find((mv) => String(mv.id) === moveIds[i])?.name ?? p.moves?.[i]?.move_name ?? "";

  if (!pkmB64) return null;

  const doSave = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const edits: Record<string, unknown> = {};
      if (nickname !== (p.nickname ?? "")) edits.nickname = nickname;
      if (Number(level) !== p.level) edits.level = Number(level);
      if (Number(gender) !== p.gender) edits.gender = Number(gender);
      if (nature !== "" && Number(nature) !== p.nature) edits.nature = Number(nature);
      if (ability !== "" && Number(ability) !== p.ability) edits.ability = Number(ability);
      if (ability !== "" && Number(abilitySlot) !== p.ability_slot) edits.ability_slot = Number(abilitySlot);
      if (heldItem !== "" && Number(heldItem) !== p.held_item) edits.held_item = Number(heldItem);
      if (ball !== "" && Number(ball) !== p.ball) edits.ball = Number(ball);
      if (shiny !== !!p.is_shiny) edits.is_shiny = shiny;
      if (isEgg !== !!p.is_egg) edits.is_egg = isEgg;
      if (exp !== "" && Number(exp) !== p.exp) edits.exp = Number(exp);
      const newMoves = pad4(moveIds.map((m) => Number(m || 0)));
      if (JSON.stringify(newMoves) !== JSON.stringify(pad4(curMoves))) edits.moves = newMoves;
      const curIvs = pad6(p.i_vs ?? []);
      const curEvs = pad6(p.e_vs ?? []);
      const newIvs = ivs.map((v) => Number(v || 0));
      const newEvs = evs.map((v) => Number(v || 0));
      if (JSON.stringify(newIvs) !== JSON.stringify(curIvs)) edits.i_vs = newIvs;
      if (JSON.stringify(newEvs) !== JSON.stringify(curEvs)) edits.e_vs = newEvs;

      if (Object.keys(edits).length === 0) {
        setMsg({ kind: "err", text: "没有需要保存的改动" });
        return;
      }
      const res = await savePkmEditsAction({ saveId, pkmB64, boxIndex, slotIndex, isParty, edits });
      if (!res.success) throw new Error(res.error ?? "保存失败");
      setMsg({ kind: "ok", text: "已保存修改" });
      router.refresh();
      setTimeout(onClose, 700);
    } catch (e) {
      setMsg({ kind: "err", text: e instanceof Error ? e.message : "保存失败" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CheckCircle2 className="size-5 text-primary" />
            编辑 · {p.species_name ?? `#${p.species}`}
            {nickname ? `「${nickname}」` : ""}
            <span className="text-sm font-normal text-muted-foreground">Lv.{level}</span>
          </DialogTitle>
          <DialogDescription>字段级编辑（PKHeX 核心）——保存后写回箱子槽位</DialogDescription>
        </DialogHeader>
        {loadErr && <p className="flex items-center gap-1 text-sm text-destructive"><AlertCircle className="size-4" /> 目录加载失败</p>}

        <Tabs defaultValue="main">
          <TabsList className="flex-wrap">
            <TabsTrigger value="main">基本信息</TabsTrigger>
            <TabsTrigger value="moves">招式</TabsTrigger>
            <TabsTrigger value="stats">能力值</TabsTrigger>
            <TabsTrigger value="met" disabled>相遇</TabsTrigger>
            <TabsTrigger value="ot" disabled>训练家</TabsTrigger>
            <TabsTrigger value="gen" disabled>世代专属</TabsTrigger>
          </TabsList>

          {/* ── 基本信息 ── */}
          <TabsContent value="main" className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="pkm-nick">昵称</Label>
              <Input id="pkm-nick" value={nickname} maxLength={12} onChange={(e) => setNickname(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="pkm-level">等级</Label>
              <Input id="pkm-level" type="number" min={1} max={100} value={level} onChange={(e) => setLevel(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>性别</Label>
              <div className="flex gap-2">
                {[["0", "♂ 雄"], ["1", "♀ 雌"], ["2", "— 无"]].map(([v, t]) => (
                  <Button key={v} type="button" size="sm" variant={gender === v ? "default" : "outline"} onClick={() => setGender(v)} aria-pressed={gender === v}>
                    {t}
                  </Button>
                ))}
              </div>
            </div>
            <div className="space-y-2">
              <Label>性格（当前：{natureName}）</Label>
              <select className="w-full rounded-md border bg-background px-3 py-2 text-sm" value={nature} onChange={(e) => setNature(e.target.value)}>
                {natures.map((n) => (
                  <option key={n.id} value={n.id}>{n.id}: {n.name}</option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label>特性（当前：{abilityName || `id ${p.ability ?? "?"}`}）</Label>
              <select className="w-full rounded-md border bg-background px-3 py-2 text-sm" value={ability} onChange={(e) => setAbility(e.target.value)}>
                <option value="">（不修改）</option>
                {abilities.map((a) => (
                  <option key={a.id} value={a.id}>{a.id}: {a.name}</option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label>特性槽位</Label>
              <select className="w-full rounded-md border bg-background px-3 py-2 text-sm" value={abilitySlot} onChange={(e) => setAbilitySlot(e.target.value)}>
                <option value="0">第 1 特性</option>
                <option value="1">第 2 特性</option>
                <option value="2">隐藏特性</option>
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="pkm-item">携带道具（道具 ID，0=无）</Label>
              <Input id="pkm-item" type="number" min={0} value={heldItem} onChange={(e) => setHeldItem(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>精灵球（当前：{ballName}）</Label>
              <select className="w-full rounded-md border bg-background px-3 py-2 text-sm" value={ball} onChange={(e) => setBall(e.target.value)}>
                {balls.map((b) => (
                  <option key={b.id} value={b.id}>{b.id}: {b.name}</option>
                ))}
              </select>
            </div>
            <div className="flex items-center justify-between rounded-md border p-3">
              <Label>闪光 ✨</Label>
              <Switch checked={shiny} onCheckedChange={setShiny} />
            </div>
            <div className="flex items-center justify-between rounded-md border p-3">
              <Label>蛋</Label>
              <Switch checked={isEgg} onCheckedChange={setIsEgg} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="pkm-exp">经验值</Label>
              <Input id="pkm-exp" type="number" min={0} value={exp} onChange={(e) => setExp(e.target.value)} />
            </div>
          </TabsContent>

          {/* ── 能力值 ── */}
          <TabsContent value="stats" className="space-y-3">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-xs text-muted-foreground">
                    <th className="py-1 text-left">能力</th>
                    <th className="py-1">个体值 IV（0-31）</th>
                    <th className="py-1">努力值 EV（0-252）</th>
                    <th className="py-1">基础</th>
                    <th className="py-1">实际</th>
                  </tr>
                </thead>
                <tbody>
                  {STAT_NAMES.map((name, i) => (
                    <tr key={name}>
                      <td className="py-1">{name}</td>
                      <td className="px-1">
                        <Input
                          type="number" min={0} max={31} className="mx-auto w-24 text-center"
                          value={ivs[i] ?? "0"}
                          onChange={(e) => setIvs((arr) => arr.map((v, j) => (j === i ? e.target.value : v)))}
                        />
                      </td>
                      <td className="px-1">
                        <Input
                          type="number" min={0} max={252} className="mx-auto w-24 text-center"
                          value={evs[i] ?? "0"}
                          onChange={(e) => setEvs((arr) => arr.map((v, j) => (j === i ? e.target.value : v)))}
                        />
                      </td>
                      <td className="px-1 text-center text-muted-foreground">{p.base_stats?.[i] ?? "—"}</td>
                      <td className="px-1 text-center">{p.calculated_stats?.[i] ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-muted-foreground">
              个体值 0–31、努力值每项 0–252（合计建议 ≤510）；保存后实际能力会由引擎重算。
            </p>
          </TabsContent>

          {/* ── 招式 ── */}
          <TabsContent value="moves" className="space-y-3">
            {moveIds.map((m, i) => (
              <div key={i} className="grid grid-cols-[auto_1fr_auto] items-center gap-3">
                <span className="text-xs text-muted-foreground">槽位 {i + 1}</span>
                <select
                  className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                  value={m}
                  onChange={(e) => setMoveIds((arr) => arr.map((x, j) => (j === i ? e.target.value : x)))}
                >
                  <option value="0">（无招式）</option>
                  {moves.map((mv) => (
                    <option key={mv.id} value={mv.id}>{mv.id}: {mv.name}</option>
                  ))}
                </select>
                <span className="text-xs text-muted-foreground">{moveName(i) || "—"}</span>
              </div>
            ))}
            <p className="text-xs text-muted-foreground">招式按槽位写入；PP 由引擎按新招式自动重置。</p>
          </TabsContent>
        </Tabs>

        {msg && (
          <p className={`flex items-center gap-1 text-sm ${msg.kind === "ok" ? "text-success" : "text-destructive"}`}>
            {msg.kind === "ok" ? <CheckCircle2 className="size-4" /> : <AlertCircle className="size-4" />}
            {msg.text}
          </p>
        )}

        <div className="flex justify-end gap-2 border-t pt-3">
          <Button variant="outline" onClick={onClose} disabled={busy}>取消</Button>
          <Button onClick={() => void doSave()} disabled={busy}>
            <Save className="size-4" />
            {busy ? "保存中…" : "保存修改"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
