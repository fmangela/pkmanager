"use client";

// [P4] 存档编辑器：箱子网格 + 队伍 + 训练家面板（boxes 首块；bag/trainer/pokedex/gen-tools/wc 后续 tab 接入）
import { useMemo, useState } from "react";
import Image from "next/image";
import { useRouter } from "@/i18n/navigation";
import { sortBoxAction, swapBoxesAction } from "@/app/actions/saves";
import { getSpriteUrl } from "@/lib/sprites";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TrainerTab } from "@/components/editor-trainer";
import { BagTab } from "@/components/editor-bag";
import { PokedexTab } from "@/components/editor-pokedex";
import { GenToolsTab } from "@/components/editor-gentools";
import { WonderCardsTab } from "@/components/editor-wondercards";
import { PokemonModal } from "@/components/pokemon-modal";
import { ShowdownImportDialog } from "@/components/showdown-import-dialog";
import { SaveBackups } from "@/components/save-backups";
import { cn } from "@/lib/utils";

export interface EditorPokemon {
  species?: number;
  species_name?: string;
  nickname?: string | null;
  level?: number;
  is_shiny?: boolean;
  gender?: number;
  nature?: number;
  nature_name?: string | null;
  ability?: number;
  ability_name?: string | null;
  held_item?: number;
  held_item_name?: string | null;
  ball?: number;
  ball_name?: string | null;
  form?: number;
  form_name?: string | null;
  is_egg?: boolean;
  calculated_stats?: number[];
  [k: string]: unknown;
}
export interface EditorSlot {
  slot_index: number;
  is_empty: boolean;
  pokemon?: EditorPokemon | null;
  [k: string]: unknown;
}
export interface EditorBox {
  box_index: number;
  box_name: string;
  capacity: number;
  slots: EditorSlot[];
  [k: string]: unknown;
}
export interface EditorDetail {
  id: string;
  filename: string;
  generation: number;
  game_version?: number | null;
  trainer_name?: string | null;
  trainer_id?: number | null;
  secret_id?: number | null;
  play_time?: number;
  pokemon_count?: number;
  box_count?: number;
  boxes: EditorBox[];
  party: EditorSlot[];
  [k: string]: unknown;
}

const SORT_OPTIONS = [
  { value: "species", label: "按物种" },
  { value: "level", label: "按等级" },
  { value: "shiny", label: "按闪光" },
  { value: "name", label: "按名字" },
] as const;

export function SaveEditor({ detail }: { detail: EditorDetail }) {
  return (
    <div className="space-y-6">
      {/* 顶部信息条 */}
      <Card>
        <CardContent className="flex flex-wrap items-center gap-x-8 gap-y-2 py-3 text-sm">
          <span>
            <strong className="text-muted-foreground">文件：</strong>
            {detail.filename}
          </span>
          <span>
            <strong className="text-muted-foreground">世代：</strong>Gen{detail.generation}
            {detail.game_version != null ? ` / v${detail.game_version}` : ""}
          </span>
          <span>
            <strong className="text-muted-foreground">训练家：</strong>
            {detail.trainer_name ?? "—"}（TID {detail.trainer_id ?? "?"}
            {detail.secret_id != null ? ` / SID ${detail.secret_id}` : ""}）
          </span>
          <span>
            <strong className="text-muted-foreground">宝可梦：</strong>
            {detail.pokemon_count ?? 0} 只
          </span>
          <div className="ml-auto">
            <SaveBackups saveId={detail.id} />
          </div>
        </CardContent>
      </Card>

      <Tabs defaultValue="boxes">
        <TabsList>
          <TabsTrigger value="boxes">箱子</TabsTrigger>
          <TabsTrigger value="trainer">训练家</TabsTrigger>
          <TabsTrigger value="bag">背包</TabsTrigger>
          <TabsTrigger value="pokedex">图鉴</TabsTrigger>
          <TabsTrigger value="gentools">世代工具</TabsTrigger>
          <TabsTrigger value="wondercards">配信</TabsTrigger>
        </TabsList>
        <TabsContent value="boxes">
          <BoxesPanel detail={detail} />
        </TabsContent>
        <TabsContent value="trainer">
          <TrainerTab saveId={detail.id} />
        </TabsContent>
        <TabsContent value="bag">
          <BagTab saveId={detail.id} />
        </TabsContent>
        <TabsContent value="pokedex">
          <PokedexTab saveId={detail.id} />
        </TabsContent>
        <TabsContent value="gentools">
          <GenToolsTab saveId={detail.id} />
        </TabsContent>
        <TabsContent value="wondercards">
          <WonderCardsTab saveId={detail.id} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function BoxesPanel({ detail }: { detail: EditorDetail }) {
  const router = useRouter();
  const [activeBox, setActiveBox] = useState(0);
  const [sortBy, setSortBy] = useState<(typeof SORT_OPTIONS)[number]["value"]>("species");
  const [swapTarget, setSwapTarget] = useState<number | "">("");
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<{
    pokemon: EditorPokemon;
    boxIndex: number;
    slotIndex: number;
    isParty: boolean;
  } | null>(null);
  const [showdownOpen, setShowdownOpen] = useState(false);

  const boxes = detail.boxes ?? [];
  const box = boxes[activeBox];
  const boxPokemonCount = useMemo(
    () => (box?.slots ?? []).filter((s) => !s.is_empty && s.pokemon).length,
    [box],
  );

  // [P4] 弹窗数据以渲染期最新 detail 解析（router.refresh 后立即可见保存结果，修复"保存后仍是旧值"观感）
  const selectedPokemon = useMemo(() => {
    if (!selected) return null;
    const slot = selected.isParty
      ? detail.party?.[selected.slotIndex]
      : detail.boxes?.[selected.boxIndex]?.slots?.[selected.slotIndex];
    return (slot?.pokemon as EditorPokemon | undefined) ?? null;
  }, [detail, selected]);

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="grid gap-6 lg:grid-cols-[1fr_260px]">
        {/* 箱子区 */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Select value={String(activeBox)} onValueChange={(v) => setActiveBox(Number(v))}>
              <SelectTrigger className="w-52">
                <SelectValue placeholder="选择箱子" />
              </SelectTrigger>
              <SelectContent>
                {boxes.map((b, i) => (
                  <SelectItem key={i} value={String(i)}>
                    {b.box_name}（{b.slots.filter((s) => !s.is_empty && s.pokemon).length}/{b.capacity}）
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <div className="flex items-center gap-2">
              <Select value={sortBy} onValueChange={(v) => setSortBy(v as typeof sortBy)}>
                <SelectTrigger className="w-32">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SORT_OPTIONS.map((o) => (
                    <SelectItem key={o.value} value={o.value}>
                      {o.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                size="sm"
                disabled={busy || boxPokemonCount === 0}
                onClick={() => run(() => sortBoxAction(detail.id, activeBox, sortBy))}
              >
                排序箱子
              </Button>
            </div>
          </div>

          {/* 箱子槽位网格（6 列 × 5 行） */}
          <div className="grid grid-cols-6 gap-1.5">
            {(box?.slots ?? []).map((slot) => {
              const p = slot.pokemon;
              const empty = slot.is_empty || !p;
              return (
                <div
                  key={slot.slot_index}
                    className={cn(
                      "relative flex aspect-square items-center justify-center rounded-md border",
                      empty ? "border-dashed bg-muted/40" : "bg-accent/60",
                      p?.is_shiny && "ring-1 ring-warning",
                    )}
                >
                  {empty ? (
                    <span className="text-[10px] text-muted-foreground/50">{slot.slot_index + 1}</span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setSelected({ pokemon: p, boxIndex: activeBox, slotIndex: slot.slot_index, isParty: false })}
                      className="h-full w-full text-left"
                      title={`${p.species_name ?? `#${p.species}`} Lv.${p.level ?? "?"}`}
                    >
                      <Image
                        src={getSpriteUrl(p.species ?? 0)}
                        alt={p.species_name ?? `#${p.species}`}
                        fill
                        sizes="64px"
                        className="object-contain p-0.5"
                        draggable={false}
                      />
                      <span className="absolute bottom-0 left-0 right-0 truncate bg-foreground/70 px-0.5 text-center text-[9px] leading-tight text-background">
                        {p.nickname && p.nickname !== p.species_name ? p.nickname : ""}Lv.{p.level ?? "?"}
                      </span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {/* 箱子操作：交换 */}
          <div className="flex items-center gap-2 text-sm">
            <span className="text-muted-foreground">与箱子交换：</span>
            <Select value={swapTarget === "" ? "" : String(swapTarget)} onValueChange={(v) => setSwapTarget(Number(v))}>
              <SelectTrigger className="w-40">
                <SelectValue placeholder="选择目标箱子" />
              </SelectTrigger>
              <SelectContent>
                {boxes.map((b, i) =>
                  i !== activeBox ? (
                    <SelectItem key={i} value={String(i)}>
                      {b.box_name}
                    </SelectItem>
                  ) : null,
                )}
              </SelectContent>
            </Select>
            <Button
              size="sm"
              variant="outline"
              disabled={busy || swapTarget === ""}
              onClick={() => run(() => swapBoxesAction(detail.id, activeBox, Number(swapTarget)))}
            >
              交换
            </Button>
            <Button size="sm" variant="outline" onClick={() => setShowdownOpen(true)}>
              导入 Showdown
            </Button>
          </div>
        </div>

        {/* 队伍面板 */}
        <Card>
          <CardHeader className="py-3">
            <CardTitle className="text-sm">队伍（{detail.party?.filter((s) => !s.is_empty && s.pokemon).length ?? 0}/6）</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {(detail.party ?? []).map((slot, i) => {
              const p = slot.pokemon;
              return (
                <button
                  key={slot.slot_index ?? i}
                  type="button"
                  disabled={!p}
                  onClick={() => p && setSelected({ pokemon: p, boxIndex: activeBox, slotIndex: slot.slot_index ?? i, isParty: true })}
                  className={cn(
                    "flex w-full items-center gap-2 rounded-md border p-1.5 text-left",
                    p ? "bg-accent/60 hover:bg-accent" : "border-dashed bg-muted/40",
                  )}
                >
                  <div className={cn("relative h-10 w-10 shrink-0", !p && "opacity-0")}>
                    {p && (
                      <Image
                        src={getSpriteUrl(p.species ?? 0)}
                        alt=""
                        fill
                        sizes="40px"
                        className="object-contain"
                        draggable={false}
                      />
                    )}
                  </div>
                  <div className="min-w-0 text-xs">
                    <p className="truncate font-medium">
                      {p ? p.species_name ?? `#${p.species}` : `槽位 ${(slot.slot_index ?? i) + 1}`}
                    </p>
                    {p && (
                      <p className="text-muted-foreground">
                        Lv.{p.level ?? "?"}
                        {p.is_shiny ? " ✨" : ""}
                      </p>
                    )}
                  </div>
                </button>
              );
            })}
          </CardContent>
        </Card>
      </div>

      <PokemonModal
        key={selected ? `${selected.boxIndex}-${selected.slotIndex}-${selected.isParty}` : "none"}
        open={!!selectedPokemon}
        onClose={() => setSelected(null)}
        pokemon={selectedPokemon}
        saveId={detail.id}
        boxIndex={selected?.boxIndex ?? 0}
        slotIndex={selected?.slotIndex ?? 0}
        isParty={selected?.isParty ?? false}
      />
      <ShowdownImportDialog
        open={showdownOpen}
        onClose={() => setShowdownOpen(false)}
        saveId={detail.id}
        defaultBoxIndex={activeBox}
      />
    </>
  );
}
