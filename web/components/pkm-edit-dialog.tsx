"use client";

// [P4] 组合封装：宝可梦深编辑对话框（分 tab：基本信息/招式 已实现；能力值/相遇/训练家/世代专属 陆续补齐）
// 由父组件按需挂载（keyed），故表单状态用惰性初值、无 effect 回填
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { savePkmEditsAction, encounterSearchAction, applyEncounterAction } from "@/app/actions/pokemon";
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
  form?: number;
  form_name?: string | null;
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
  held_item_name?: string | null;
  ball?: number;
  ball_name?: string | null;
  exp?: number;
  i_vs?: number[];
  e_vs?: number[];
  base_stats?: number[];
  calculated_stats?: number[];
  met_location?: number;
  met_level?: number;
  met_date?: string | null;
  egg_location?: number;
  egg_date?: string | null;
  origin_game?: number;
  origin_game_name?: string | null;
  original_trainer_name?: string | null;
  original_trainer_gender?: number;
  handling_trainer_name?: string | null;
  handling_trainer_gender?: number;
  handling_trainer_language?: number;
  affection?: number | null;
  is_favorite?: boolean;
  tid?: number;
  sid?: number;
  fateful_encounter?: boolean;
  hyper_train_flags?: boolean[];
  contest_cool?: number;
  contest_beauty?: number;
  contest_cute?: number;
  contest_smart?: number;
  contest_tough?: number;
  contest_sheen?: number;
  height_scalar?: number;
  weight_scalar?: number;
  scale?: number;
  purification?: number | null;
  shiny_leaf?: number | null;
  poke_star_fame?: number | null;
  combat_power?: number | null;
  spirit?: number | null;
  mood?: number | null;
  markings?: number[];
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
  // 相遇信息
  const [metLocation, setMetLocation] = useState(String(p.met_location ?? 0));
  const [metLevel, setMetLevel] = useState(String(p.met_level ?? 0));
  const [metDate, setMetDate] = useState(p.met_date ?? "");
  const [eggLocation, setEggLocation] = useState(String(p.egg_location ?? 0));
  const [eggDate, setEggDate] = useState(p.egg_date ?? "");
  const [originGame, setOriginGame] = useState(String(p.origin_game ?? 0));
  // 训练家
  const [otName, setOtName] = useState(p.original_trainer_name ?? "");
  const [otGender, setOtGender] = useState(String(p.original_trainer_gender ?? 0));
  const [tid16, setTid16] = useState(String(p.tid ?? 0));
  const [sid16, setSid16] = useState(String(p.sid ?? 0));
  const [htName, setHtName] = useState(p.handling_trainer_name ?? "");
  const [htGender, setHtGender] = useState(String(p.handling_trainer_gender ?? 0));
  const [htLang, setHtLang] = useState(String(p.handling_trainer_language ?? 0));
  const [affection, setAffection] = useState(String(p.affection ?? 0));
  const [favorite, setFavorite] = useState(!!p.is_favorite);
  // 物种改选（老 MainTab 核心：搜索选物种；改后建议到其余 tab 调特性/能力并校验合法性）
  const [speciesId, setSpeciesId] = useState(String(p.species ?? 0));
  const [speciesQ, setSpeciesQ] = useState("");
  const [speciesOpen, setSpeciesOpen] = useState(false);
  const [form, setForm] = useState(String(p.form ?? 0));
  const [spList, setSpList] = useState<CatalogEntry[]>([]);
  // 世代专属
  const [fateful, setFateful] = useState(!!p.fateful_encounter);
  const [hyper, setHyper] = useState<string[]>(Array.from({ length: 6 }, (_, i) => (p.hyper_train_flags?.[i] ? "1" : "0")));
  const [contest, setContest] = useState<Record<string, string>>({
    contest_cool: String(p.contest_cool ?? 0),
    contest_beauty: String(p.contest_beauty ?? 0),
    contest_cute: String(p.contest_cute ?? 0),
    contest_smart: String(p.contest_smart ?? 0),
    contest_tough: String(p.contest_tough ?? 0),
    contest_sheen: String(p.contest_sheen ?? 0),
  });
  const [hScalar, setHScalar] = useState(String(p.height_scalar ?? 0));
  const [wScalar, setWScalar] = useState(String(p.weight_scalar ?? 0));
  const [scale, setScale] = useState(String(p.scale ?? 0));
  const [dyn, setDyn] = useState<Record<string, string>>({
    purification: p.purification == null ? "" : String(p.purification),
    shiny_leaf: p.shiny_leaf == null ? "" : String(p.shiny_leaf),
    poke_star_fame: p.poke_star_fame == null ? "" : String(p.poke_star_fame),
    combat_power: p.combat_power == null ? "" : String(p.combat_power),
    spirit: p.spirit == null ? "" : String(p.spirit),
    mood: p.mood == null ? "" : String(p.mood),
  });
  const MARK_NAMES = ["○ 圆圈", "△ 三角", "□ 方块", "♥ 爱心", "★ 星星", "◇ 菱形"];
  const [marks, setMarks] = useState<string[]>(pad6(p.markings ?? []).map(String));
  const [items, setItems] = useState<CatalogEntry[]>([]);
  // 合法遭遇（相遇 tab）
  interface EncItem {
    index: number;
    encounter_type?: string;
    version_name?: string;
    location_name?: string | null;
    level_min?: number;
    level_max?: number;
    shiny?: string;
    move_names?: string[];
    recompute_token?: string;
    long_name?: string;
  }
  const [encSpecies, setEncSpecies] = useState(String(p.species ?? 0));
  const [encMin, setEncMin] = useState("");
  const [encMax, setEncMax] = useState("");
  const [encItems, setEncItems] = useState<EncItem[]>([]);
  const [encBusy, setEncBusy] = useState(false);
  const [encInfo, setEncInfo] = useState<string | null>(null);

  useEffect(() => {
    void getCatalogAction("natures", "zh-Hans").then(setNatures).catch(() => setLoadErr(true));
    void getCatalogAction("abilities", "zh-Hans").then(setAbilities).catch(() => setLoadErr(true));
    void getCatalogAction("moves", "zh-Hans").then(setMoves).catch(() => setLoadErr(true));
    void getCatalogAction("species", "zh-Hans").then(setSpList).catch(() => setLoadErr(true));
    void getCatalogAction("items", "zh-Hans")
      .then((itemRows) => {
        setItems(itemRows);
        setBalls(itemRows.filter((i) => i.id >= 1 && i.id <= 26));
      })
      .catch(() => setLoadErr(true));
  }, []);

  const natureName = useMemo(() => natures.find((n) => String(n.id) === nature)?.name ?? p.nature_name ?? "—", [natures, nature, p]);
  const ballName = useMemo(() => balls.find((b) => String(b.id) === ball)?.name ?? p.ball_name ?? "—", [balls, ball, p]);
  const abilityName = useMemo(() => abilities.find((a) => String(a.id) === ability)?.name ?? "", [abilities, ability]);
  const speciesName = useMemo(
    () => spList.find((s) => String(s.id) === speciesId)?.name ?? p.species_name ?? `#${p.species}`,
    [spList, speciesId, p],
  );
  const filteredSpecies = useMemo(() => {
    const q = speciesQ.trim().toLowerCase();
    if (!q) return spList.slice(0, 40);
    const hits = spList.filter((s) => s.name.toLowerCase().includes(q) || String(s.id) === q);
    return hits.slice(0, 60);
  }, [spList, speciesQ]);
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
      // 相遇信息
      if (Number(metLocation) !== (p.met_location ?? 0)) edits.met_location = Number(metLocation);
      if (Number(metLevel) !== (p.met_level ?? 0)) edits.met_level = Number(metLevel);
      if (metDate !== "" && metDate !== (p.met_date ?? "")) edits.met_date = metDate;
      if (Number(eggLocation) !== (p.egg_location ?? 0)) edits.egg_location = Number(eggLocation);
      if (eggDate !== "" && eggDate !== (p.egg_date ?? "")) edits.egg_date = eggDate;
      if (Number(originGame) !== (p.origin_game ?? 0)) edits.origin_game = Number(originGame);
      // 训练家
      if (otName !== (p.original_trainer_name ?? "")) edits.original_trainer_name = otName;
      if (Number(otGender) !== (p.original_trainer_gender ?? 0)) edits.original_trainer_gender = Number(otGender);
      if (tid16 !== "" && Number(tid16) !== (p.tid ?? 0)) edits.tid16 = Number(tid16);
      if (sid16 !== "" && Number(sid16) !== (p.sid ?? 0)) edits.sid16 = Number(sid16);
      if (htName !== (p.handling_trainer_name ?? "")) edits.handling_trainer_name = htName;
      if (Number(htGender) !== (p.handling_trainer_gender ?? 0)) edits.handling_trainer_gender = Number(htGender);
      if (Number(htLang) !== (p.handling_trainer_language ?? 0)) edits.handling_trainer_language = Number(htLang);
      if (Number(affection) !== (p.affection ?? 0)) edits.affection = Number(affection);
      if (favorite !== !!p.is_favorite) edits.is_favorite = favorite;
      // 物种/形态
      if (speciesId !== "" && Number(speciesId) !== p.species) edits.species = Number(speciesId);
      if (form !== "" && Number(form) !== p.form) edits.form = Number(form);
      // 世代专属
      if (fateful !== !!p.fateful_encounter) edits.fateful_encounter = fateful;
      const curHyper = pad6((p.hyper_train_flags ?? []).map((f) => (f ? 1 : 0)));
      const newHyper = hyper.map((v) => (v === "1" ? 1 : 0));
      if (JSON.stringify(newHyper) !== JSON.stringify(curHyper)) edits.hyper_train_flags = hyper.map((v) => v === "1");
      (["contest_cool", "contest_beauty", "contest_cute", "contest_smart", "contest_tough", "contest_sheen"] as const).forEach((k) => {
        if (Number(contest[k]) !== (p[k] ?? 0)) edits[k] = Number(contest[k]);
      });
      if (Number(hScalar) !== (p.height_scalar ?? 0)) edits.height_scalar = Number(hScalar);
      if (Number(wScalar) !== (p.weight_scalar ?? 0)) edits.weight_scalar = Number(wScalar);
      if (Number(scale) !== (p.scale ?? 0)) edits.scale = Number(scale);
      (["purification", "shiny_leaf", "poke_star_fame", "combat_power", "spirit", "mood"] as const).forEach((k) => {
        const cur = p[k] == null ? "" : String(p[k]);
        if (dyn[k] !== cur && dyn[k] !== "") edits[k] = Number(dyn[k]);
      });
      const curMarks = pad6(p.markings ?? []);
      const newMarks = pad6(marks.map((m) => Number(m || 0)));
      if (JSON.stringify(newMarks) !== JSON.stringify(curMarks)) edits.markings = newMarks;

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

  const doEncSearch = async () => {
    const sp = Number(encSpecies);
    if (!sp || sp < 1 || sp > 1025) {
      setMsg({ kind: "err", text: "请输入有效物种编号（1-1025）" });
      return;
    }
    setEncBusy(true);
    setEncInfo(null);
    setEncItems([]);
    try {
      const res = await encounterSearchAction({
        saveId,
        species: sp,
        levelMin: encMin ? Number(encMin) : undefined,
        levelMax: encMax ? Number(encMax) : undefined,
      });
      if (!res.success) throw new Error(res.error ?? "搜索失败");
      const d = res.data as { totalCount?: number; items?: EncItem[] };
      setEncItems(d.items ?? []);
      setEncInfo(d.totalCount != null ? `共找到 ${d.totalCount} 条合法遭遇` : "");
    } catch (e) {
      setMsg({ kind: "err", text: e instanceof Error ? e.message : "搜索失败" });
    } finally {
      setEncBusy(false);
    }
  };

  const doEncApply = async (it: EncItem) => {
    if (!pkmB64 || !it.recompute_token) return;
    setEncBusy(true);
    try {
      const res = await applyEncounterAction({
        saveId,
        pkmB64,
        recomputeToken: it.recompute_token,
        boxIndex,
        slotIndex,
        isParty,
      });
      if (!res.success) throw new Error(res.error ?? "应用失败");
      const fields = ((res.data as { appliedFields?: string[] } | null)?.appliedFields ?? []).join("、");
      setMsg({ kind: "ok", text: `已应用遭遇约束：${fields || "完成"}` });
      router.refresh();
      setTimeout(onClose, 1200);
    } catch (e) {
      setMsg({ kind: "err", text: e instanceof Error ? e.message : "应用失败" });
    } finally {
      setEncBusy(false);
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
            <TabsTrigger value="met">相遇</TabsTrigger>
            <TabsTrigger value="ot">训练家</TabsTrigger>
            <TabsTrigger value="gen">世代专属</TabsTrigger>
          </TabsList>

          {/* ── 基本信息 ── */}
          <TabsContent value="main" className="grid gap-4 sm:grid-cols-2">
            <div className="relative space-y-2 sm:col-span-2">
              <Label>物种（当前：{speciesName} · #{speciesId || p.species}）</Label>
              <Button type="button" variant="outline" className="w-full justify-between" onClick={() => setSpeciesOpen((o) => !o)}>
                {speciesOpen ? "收起选择" : "更改物种…"}
              </Button>
              {speciesOpen && (
                <div className="absolute z-20 mt-1 w-full rounded-md border bg-popover shadow-md">
                  <Input
                    autoFocus
                    placeholder="输入中文名 / 编号搜索（如：皮卡丘 / 25）"
                    value={speciesQ}
                    onChange={(e) => setSpeciesQ(e.target.value)}
                    className="rounded-b-none border-0 border-b"
                  />
                  <div className="max-h-56 overflow-y-auto p-1">
                    {filteredSpecies.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        className="block w-full rounded px-2 py-1 text-left text-sm hover:bg-accent"
                        onClick={() => {
                          setSpeciesId(String(s.id));
                          setSpeciesOpen(false);
                          setSpeciesQ("");
                        }}
                      >
                        <span className="text-muted-foreground">#{s.id}</span> {s.name}
                      </button>
                    ))}
                    {filteredSpecies.length === 0 && (
                      <p className="px-2 py-4 text-center text-xs text-muted-foreground">无匹配物种</p>
                    )}
                  </div>
                </div>
              )}
              <p className="text-xs text-muted-foreground">
                更改物种后请用「能力值/招式/特性」等 tab 配合调整；保存后可点弹窗「校验合法性」复核。
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="pkm-form">形态（{p.form_name ?? "默认"}，0=默认）</Label>
              <Input id="pkm-form" type="number" min={0} value={form} onChange={(e) => setForm(e.target.value)} />
            </div>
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
              <Label htmlFor="pkm-item">携带道具（道具 ID，0=无；当前：{items.find((x) => String(x.id) === heldItem)?.name ?? p.held_item_name ?? "—"}）</Label>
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

          {/* ── 相遇信息 ── */}
          <TabsContent value="met" className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="pkm-ot-name">来源游戏（当前：{p.origin_game_name ?? "—"}）</Label>
              <Input id="pkm-met-game" type="number" min={0} value={originGame} onChange={(e) => setOriginGame(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="pkm-met-loc">相遇地点 ID</Label>
              <Input id="pkm-met-loc" type="number" min={0} value={metLocation} onChange={(e) => setMetLocation(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="pkm-met-lv">相遇等级</Label>
              <Input id="pkm-met-lv" type="number" min={0} max={100} value={metLevel} onChange={(e) => setMetLevel(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="pkm-met-date">相遇日期</Label>
              <Input id="pkm-met-date" type="date" value={metDate} onChange={(e) => setMetDate(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="pkm-egg-loc">蛋地点 ID（60002=诞生地）</Label>
              <Input id="pkm-egg-loc" type="number" min={0} value={eggLocation} onChange={(e) => setEggLocation(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="pkm-egg-date">蛋日期</Label>
              <Input id="pkm-egg-date" type="date" value={eggDate} onChange={(e) => setEggDate(e.target.value)} />
            </div>
            <p className="text-xs text-muted-foreground sm:col-span-2">
              地点为 PKHeX 世代内位置编号；改来源游戏请填游戏版本编号（如 33=究极之日）。保持空日期=不修改。
            </p>

            {/* 合法遭遇选择 */}
            <div className="rounded-md border p-3 sm:col-span-2">
              <p className="mb-2 text-sm font-medium">合法遭遇（可选模板直接应用到本宝可梦）</p>
              <div className="flex flex-wrap items-end gap-2">
                <div className="space-y-1">
                  <Label htmlFor="pkm-enc-sp" className="text-xs">物种编号</Label>
                  <Input id="pkm-enc-sp" type="number" min={1} max={1025} className="w-24" value={encSpecies} onChange={(e) => setEncSpecies(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="pkm-enc-min" className="text-xs">最低等级</Label>
                  <Input id="pkm-enc-min" type="number" min={1} className="w-20" value={encMin} onChange={(e) => setEncMin(e.target.value)} placeholder="不限" />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="pkm-enc-max" className="text-xs">最高等级</Label>
                  <Input id="pkm-enc-max" type="number" min={1} max={100} className="w-20" value={encMax} onChange={(e) => setEncMax(e.target.value)} placeholder="不限" />
                </div>
                <Button size="sm" variant="outline" disabled={encBusy} onClick={() => void doEncSearch()}>
                  搜索合法遭遇
                </Button>
              </div>
              {encInfo && <p className="mt-2 text-xs text-muted-foreground">{encInfo}</p>}
              {encItems.length > 0 && (
                <div className="mt-2 max-h-44 space-y-1 overflow-y-auto rounded border p-1">
                  {encItems.slice(0, 50).map((it, i) => (
                    <div key={`${it.index ?? i}-${i}`} className="flex items-center justify-between gap-2 rounded px-2 py-1 text-xs hover:bg-accent/50">
                      <span className="min-w-0 flex-1 truncate">
                        {it.encounter_type} · {it.version_name ?? ""}
                        {it.location_name ? ` · ${it.location_name}` : ""} · Lv.{it.level_min ?? "?"}–{it.level_max ?? "?"}
                        {it.shiny && it.shiny !== "Never" ? ` · ✨${it.shiny}` : ""}
                        {it.move_names?.length ? ` · ${it.move_names.slice(0, 2).join("/")}` : ""}
                      </span>
                      <Button
                        size="sm"
                        variant="default"
                        disabled={encBusy}
                        onClick={() => void doEncApply(it)}
                      >
                        应用
                      </Button>
                    </div>
                  ))}
                </div>
              )}
              <p className="mt-2 text-xs text-muted-foreground">
                选择一条遭遇后点「应用」：引擎会把该遭遇的合法约束（版本/球/地点/蛋等）写到本宝可梦并写回槽位。应用会基于当前已保存数据，若有未保存改动请先「保存修改」。
              </p>
            </div>
          </TabsContent>

          {/* ── 训练家 ── */}
          <TabsContent value="ot" className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="pkm-ot-name">初训家（OT）</Label>
              <Input id="pkm-ot-name" value={otName} maxLength={12} onChange={(e) => setOtName(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>OT 性别</Label>
              <div className="flex gap-2">
                {[["0", "♂"], ["1", "♀"]].map(([v, t]) => (
                  <Button key={v} type="button" size="sm" variant={otGender === v ? "default" : "outline"} onClick={() => setOtGender(v)} aria-pressed={otGender === v}>
                    {t}
                  </Button>
                ))}
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="pkm-tid">训练家 ID (TID)</Label>
              <Input id="pkm-tid" type="number" min={0} max={65535} value={tid16} onChange={(e) => setTid16(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="pkm-sid">里 ID (SID)</Label>
              <Input id="pkm-sid" type="number" min={0} max={65535} value={sid16} onChange={(e) => setSid16(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="pkm-ht">现持有人（HT，可留空=与 OT 相同）</Label>
              <Input id="pkm-ht" value={htName} maxLength={12} onChange={(e) => setHtName(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>HT 性别</Label>
              <div className="flex gap-2">
                {[["0", "♂"], ["1", "♀"]].map(([v, t]) => (
                  <Button key={v} type="button" size="sm" variant={htGender === v ? "default" : "outline"} onClick={() => setHtGender(v)} aria-pressed={htGender === v}>
                    {t}
                  </Button>
                ))}
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="pkm-htlang">HT 语言代号（0-9：日英法意德西韩中简中繁…）</Label>
              <Input id="pkm-htlang" type="number" min={0} max={9} value={htLang} onChange={(e) => setHtLang(e.target.value)} />
            </div>
            {p.affection != null ? (
              <div className="space-y-2">
                <Label htmlFor="pkm-aff">好感度（Amie 0-255）</Label>
                <Input id="pkm-aff" type="number" min={0} max={255} value={affection} onChange={(e) => setAffection(e.target.value)} />
              </div>
            ) : (
              <p className="flex items-center rounded-md border p-3 text-xs text-muted-foreground sm:col-span-2">
                该宝可梦（当前世代/格式）无好感度存储位，不提供修改。
              </p>
            )}
            <div className="flex items-center justify-between rounded-md border p-3">
              <Label>收藏 ★</Label>
              <Switch checked={favorite} onCheckedChange={setFavorite} />
            </div>
          </TabsContent>

          {/* ── 世代专属 ── */}
          <TabsContent value="gen" className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex items-center justify-between rounded-md border p-3">
                <Label>命运邂逅（配信/神兽标记）</Label>
                <Switch checked={fateful} onCheckedChange={setFateful} />
              </div>
              <div className="flex items-center justify-between rounded-md border p-3">
                <Label>华丽大赛/缎带等高级字段</Label>
                <span className="text-xs text-muted-foreground">见下方</span>
              </div>
            </div>

            <div>
              <p className="mb-2 text-sm font-medium">极限特训（Hyper Training，须 Lv.100，Gen7+）</p>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                {STAT_NAMES.map((name, i) => (
                  <label key={name} className="flex items-center gap-2 rounded-md border px-2 py-1.5 text-sm">
                    <input
                      type="checkbox"
                      className="size-4"
                      checked={hyper[i] === "1"}
                      onChange={(e) => setHyper((arr) => arr.map((v, j) => (j === i ? (e.target.checked ? "1" : "0") : v)))}
                    />
                    {name}
                  </label>
                ))}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              {[
                ["contest_cool", "华丽大赛·帅气"],
                ["contest_beauty", "华丽大赛·美丽"],
                ["contest_cute", "华丽大赛·可爱"],
                ["contest_smart", "华丽大赛·聪明"],
                ["contest_tough", "华丽大赛·强壮"],
                ["contest_sheen", "华丽大赛·光泽"],
              ].map(([k, t]) => (
                <div key={k} className="space-y-1">
                  <Label htmlFor={`pkm-${k}`} className="text-xs">{t}</Label>
                  <Input id={`pkm-${k}`} type="number" min={0} max={255} value={contest[k]} onChange={(e) => setContest((c) => ({ ...c, [k]: e.target.value }))} />
                </div>
              ))}
            </div>

            <div>
              <p className="mb-2 text-sm font-medium">外观标记（Markings：0=无 / 1=蓝 / 2=红）</p>
              <div className="grid gap-2 sm:grid-cols-3">
                {MARK_NAMES.map((name, i) => (
                  <label key={name} className="flex items-center gap-2 rounded-md border px-2 py-1.5 text-sm">
                    <span className="flex-1">{name}</span>
                    <select
                      className="w-16 rounded-md border bg-background px-1 py-1 text-xs"
                      value={marks[i] ?? "0"}
                      onChange={(e) => setMarks((arr) => arr.map((v, j) => (j === i ? e.target.value : v)))}
                    >
                      <option value="0">无</option>
                      <option value="1">蓝</option>
                      <option value="2">红</option>
                    </select>
                  </label>
                ))}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <Label htmlFor="pkm-hs">身高标量（0-255）</Label>
                <Input id="pkm-hs" type="number" min={0} max={255} value={hScalar} onChange={(e) => setHScalar(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="pkm-ws">体重标量（0-255）</Label>
                <Input id="pkm-ws" type="number" min={0} max={255} value={wScalar} onChange={(e) => setWScalar(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="pkm-scale">体型等级（0-3/0-4）</Label>
                <Input id="pkm-scale" type="number" min={0} max={4} value={scale} onChange={(e) => setScale(e.target.value)} />
              </div>
            </div>

            {(p.purification != null || p.shiny_leaf != null || p.poke_star_fame != null || p.combat_power != null || p.spirit != null || p.mood != null) && (
              <div className="grid gap-3 sm:grid-cols-3">
                {p.purification != null && (
                  <div className="space-y-1">
                    <Label htmlFor="pkm-purif">暗黑宝可梦净化</Label>
                    <Input id="pkm-purif" type="number" value={dyn.purification} onChange={(e) => setDyn((d) => ({ ...d, purification: e.target.value }))} />
                  </div>
                )}
                {p.shiny_leaf != null && (
                  <div className="space-y-1">
                    <Label htmlFor="pkm-leaf">闪光叶（raw）</Label>
                    <Input id="pkm-leaf" type="number" value={dyn.shiny_leaf} onChange={(e) => setDyn((d) => ({ ...d, shiny_leaf: e.target.value }))} />
                  </div>
                )}
                {p.poke_star_fame != null && (
                  <div className="space-y-1">
                    <Label htmlFor="pkm-fame">PokeStar Fame</Label>
                    <Input id="pkm-fame" type="number" value={dyn.poke_star_fame} onChange={(e) => setDyn((d) => ({ ...d, poke_star_fame: e.target.value }))} />
                  </div>
                )}
                {p.combat_power != null && (
                  <div className="space-y-1">
                    <Label htmlFor="pkm-cp">Combat Power</Label>
                    <Input id="pkm-cp" type="number" value={dyn.combat_power} onChange={(e) => setDyn((d) => ({ ...d, combat_power: e.target.value }))} />
                  </div>
                )}
                {p.spirit != null && (
                  <div className="space-y-1">
                    <Label htmlFor="pkm-spirit">精神（Spirit）</Label>
                    <Input id="pkm-spirit" type="number" value={dyn.spirit} onChange={(e) => setDyn((d) => ({ ...d, spirit: e.target.value }))} />
                  </div>
                )}
                {p.mood != null && (
                  <div className="space-y-1">
                    <Label htmlFor="pkm-mood">心情（Mood）</Label>
                    <Input id="pkm-mood" type="number" value={dyn.mood} onChange={(e) => setDyn((d) => ({ ...d, mood: e.target.value }))} />
                  </div>
                )}
              </div>
            )}
            <p className="text-xs text-muted-foreground">按当前宝可梦所属世代自动显示相关字段；不支持的字段自动隐藏。</p>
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
