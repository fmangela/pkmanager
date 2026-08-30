"use client";

// [P4] 配信 Wonder Card tab（可注入列表 + 已注入槽位 + 注入/移除/清空）
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "@/i18n/navigation";
import {
  listAvailableCards,
  listInjectedCards,
  injectCardAction,
  removeCardAction,
  clearCardsAction,
} from "@/app/actions/wondercards";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent } from "@/components/ui/card";
import { AlertCircle, Gift, Trash2 } from "lucide-react";

interface AvailableCard {
  id: string;
  card_id: number;
  game_version: string;
  title: string;
  description?: string | null;
  species_id?: number | null;
  item_id?: number | null;
  language: string;
  card_type: string;
  release_date?: Date | string | null;
}
interface InjectedSlot {
  slot: number;
  card_id: number;
  title: string;
  species_id?: number | null;
  species_name?: string;
  item_id?: number | null;
  card_type: string;
}

const LANGUAGES = ["CHS", "CHT", "ENG", "JPN", "GER", "FRE", "ITA", "SPA", "KOR"];

export function WonderCardsTab({ saveId }: { saveId: string }) {
  const router = useRouter();
  const [cards, setCards] = useState<AvailableCard[]>([]);
  const [injected, setInjected] = useState<InjectedSlot[]>([]);
  const [language, setLanguage] = useState("CHS");
  const [selectedCard, setSelectedCard] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [c, i] = await Promise.all([
      listAvailableCards(saveId, language === "ALL" ? undefined : language),
      listInjectedCards(saveId),
    ]);
    setCards(c as unknown as AvailableCard[]);
    setInjected(i as unknown as InjectedSlot[]);
    setError(null);
  }, [saveId, language]);

  useEffect(() => {
    let cancelled = false;
    const doLoad = async () => {
      try {
        const [c, i] = await Promise.all([
          listAvailableCards(saveId, language === "ALL" ? undefined : language),
          listInjectedCards(saveId),
        ]);
        if (cancelled) return;
        setCards(c as unknown as AvailableCard[]);
        setInjected(i as unknown as InjectedSlot[]);
        setError(null);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "加载失败");
      }
    };
    void doLoad();
    return () => {
      cancelled = true;
    };
  }, [saveId, language]);

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fn();
      if (res && typeof res === "object" && "success" in res && !(res as { success: boolean }).success) {
        setError((res as { error?: string }).error ?? "操作失败");
      }
      await load();
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "操作失败");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {/* 可注入列表 */}
      <Card>
        <CardContent className="space-y-3 p-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-medium">可注入配信卡（{cards.length}）</h3>
            <Select value={language} onValueChange={setLanguage}>
              <SelectTrigger className="w-28">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">全部</SelectItem>
                {LANGUAGES.map((l) => (
                  <SelectItem key={l} value={l}>
                    {l}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="max-h-[420px] space-y-1 overflow-y-auto">
            {cards.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setSelectedCard(selectedCard === c.id ? "" : c.id)}
                className={`w-full rounded-md border px-3 py-2 text-left text-sm transition-colors ${
                  selectedCard === c.id ? "border-primary bg-accent" : "hover:bg-accent/50"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-medium">
                    {c.title || `#${c.card_id}（无标题）`}
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground">#{c.card_id}</span>
                </div>
                <div className="mt-0.5 flex gap-2 text-xs text-muted-foreground">
                  <span>{c.game_version}</span>
                  <span>{c.card_type}</span>
                  {c.species_id != null && <span>物种 #{c.species_id}</span>}
                  {c.item_id != null && <span>道具 #{c.item_id}</span>}
                </div>
              </button>
            ))}
            {cards.length === 0 && (
              <p className="py-8 text-center text-sm text-muted-foreground">无可用配信卡</p>
            )}
          </div>

          <Button
            className="w-full"
            disabled={busy || !selectedCard}
            onClick={() => run(() => injectCardAction({ saveId, cardId: selectedCard }))}
          >
            <Gift className="size-4" />
            注入所选配信
          </Button>
        </CardContent>
      </Card>

      {/* 已注入槽位 */}
      <Card>
        <CardContent className="space-y-3 p-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-medium">已注入槽位（{injected.length}）</h3>
            {injected.length > 0 && (
              <Button
                size="sm"
                variant="destructive"
                disabled={busy}
                onClick={() => run(() => clearCardsAction(saveId))}
              >
                <Trash2 className="size-3.5" />
                全部清空
              </Button>
            )}
          </div>

          <div className="space-y-1.5">
            {injected.map((s) => (
              <div key={s.slot} className="flex items-center justify-between rounded-md border px-3 py-2 text-sm">
                <div className="min-w-0">
                  <p className="truncate font-medium">
                    <span className="text-muted-foreground">[{s.slot}]</span> {s.title}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    #{s.card_id} · {s.card_type}
                    {s.species_name ? ` · ${s.species_name}` : s.species_id != null ? ` · 物种 #${s.species_id}` : ""}
                    {s.item_id != null ? ` · 道具 #${s.item_id}` : ""}
                  </p>
                </div>
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(() => removeCardAction({ saveId, slot: s.slot }))}>
                  <Trash2 className="size-3.5" />
                </Button>
              </div>
            ))}
            {injected.length === 0 && (
              <p className="py-8 text-center text-sm text-muted-foreground">尚无已注入配信</p>
            )}
          </div>
        </CardContent>
      </Card>

      {error && (
        <p className="flex items-center gap-1 text-sm text-destructive lg:col-span-2">
          <AlertCircle className="size-4" />
          {error}
        </p>
      )}
    </div>
  );
}
