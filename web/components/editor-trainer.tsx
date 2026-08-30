"use client";

// [P4] 训练家编辑 tab（读取 get_trainer → 表单 → save_trainer）
import { useCallback, useEffect, useState } from "react";
import { getTrainerAction, saveTrainerAction } from "@/app/actions/editor";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AlertCircle, CheckCircle2 } from "lucide-react";

interface TrainerState {
  ot?: string;
  money?: number;
  coins?: number;
  bp?: number;
  playedHours?: number;
  playedMinutes?: number;
  playedSeconds?: number;
  language?: number;
  gender?: number;
  tid?: string;
  sid?: string;
  capability?: { max_money?: number; max_string_length_trainer?: number; has_coins?: boolean; has_bp?: boolean };
}

export function TrainerTab({ saveId }: { saveId: string }) {
  const [trainer, setTrainer] = useState<TrainerState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getTrainerAction(saveId)
      .then((res) =>
        res.success
          ? res.data
          : Promise.reject(new Error(res.error ?? "读取训练家信息失败")),
      )
      .then((t) =>
        setTrainer({
          ot: t.ot,
          money: t.money as number | undefined,
          coins: t.coins as number | undefined,
          bp: t.bp as number | undefined,
          playedHours: t.played_hours as number | undefined,
          playedMinutes: t.played_minutes as number | undefined,
          playedSeconds: t.played_seconds as number | undefined,
          language: t.language as number | undefined,
          gender: t.gender as number | undefined,
          tid: t.display_tid as string | undefined,
          sid: t.display_sid as string | undefined,
          capability: (t.capability as TrainerState["capability"]) ?? undefined,
        }),
      )
      .catch((e) => setError(e.message));
  }, [saveId]);

  const set = useCallback((k: keyof TrainerState, v: unknown) => {
    setTrainer((prev) => (prev ? { ...prev, [k]: v } : prev));
    setSaved(false);
  }, []);

  const save = async () => {
    if (!trainer) return;
    setBusy(true);
    setError(null);
    const res = await saveTrainerAction({
      saveId,
      trainer: {
        ot: trainer.ot,
        money: trainer.money,
        coins: trainer.coins,
        bp: trainer.bp,
        played_hours: trainer.playedHours,
        played_minutes: trainer.playedMinutes,
        played_seconds: trainer.playedSeconds,
        language: trainer.language,
        gender: trainer.gender,
      },
    });
    setBusy(false);
    if (res.success) setSaved(true);
    else setError(res.error ?? "保存失败");
  };

  if (error && !trainer) {
    return <p className="text-sm text-destructive">{error}</p>;
  }
  if (!trainer) {
    return <p className="text-sm text-muted-foreground">加载中...</p>;
  }

  const cap = trainer.capability;
  return (
    <div className="max-w-xl space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="space-y-1">
          <Label>训练家名（≤{cap?.max_string_length_trainer ?? 12} 字符）</Label>
          <Input value={trainer.ot ?? ""} maxLength={cap?.max_string_length_trainer ?? 12} onChange={(e) => set("ot", e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label>金钱</Label>
          <Input
            type="number"
            value={trainer.money ?? ""}
            max={cap?.max_money ?? 9999999}
            onChange={(e) => set("money", Number(e.target.value))}
          />
        </div>
        {cap?.has_coins && (
          <div className="space-y-1">
            <Label>硬币</Label>
            <Input type="number" value={trainer.coins ?? ""} onChange={(e) => set("coins", Number(e.target.value))} />
          </div>
        )}
        {cap?.has_bp && (
          <div className="space-y-1">
            <Label>BP</Label>
            <Input type="number" value={trainer.bp ?? ""} onChange={(e) => set("bp", Number(e.target.value))} />
          </div>
        )}
        <div className="space-y-1">
          <Label>游戏时间（时）</Label>
          <Input
            type="number"
            value={trainer.playedHours ?? ""}
            onChange={(e) => set("playedHours", Number(e.target.value))}
          />
        </div>
        <div className="space-y-1">
          <Label>游戏时间（分）</Label>
          <Input
            type="number"
            min={0}
            max={59}
            value={trainer.playedMinutes ?? ""}
            onChange={(e) => set("playedMinutes", Number(e.target.value))}
          />
        </div>
      </div>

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
        <span className="ml-auto text-xs text-muted-foreground">
          TID {trainer.tid ?? "?"} / SID {trainer.sid ?? "?"}
        </span>
      </div>
    </div>
  );
}
