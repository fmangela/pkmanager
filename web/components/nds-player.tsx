"use client";

// [P4] NDS 模拟器播放器（melonDS WebMelon：双屏画布 + ROM/存档 + 键盘 + 同步回写）
// 封装见 lib/melonds.ts（迁移自旧 client，含 WebGL monkey-patch）
import { useCallback, useEffect, useRef, useState } from "react";
import { createNdsEmulator, NDS_KEY_MAP, type NdsEmulator } from "@/lib/melonds";
import { syncSaveAction } from "@/app/actions/emulator";
import { Button } from "@/components/ui/button";
import { AlertCircle, CheckCircle2, Pause, Play, Save } from "lucide-react";

export function NdsEmulatorPlayer({ romUrl, saveUrl, saveId }: { romUrl: string; saveUrl: string | null; saveId: string | null }) {
  const topRef = useRef<HTMLCanvasElement>(null);
  const bottomRef = useRef<HTMLCanvasElement>(null);
  const emuRef = useRef<NdsEmulator | null>(null);
  const [status, setStatus] = useState("加载 NDS 模拟器...");
  const [ready, setReady] = useState(false);
  const [paused, setPaused] = useState(false);
  const [message, setMessage] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  const init = useCallback(async () => {
    const top = topRef.current;
    const bottom = bottomRef.current;
    if (!top || !bottom) throw new Error("画布不可用");
    const emu = await createNdsEmulator(top, bottom);
    emuRef.current = emu;

    // 下载 ROM + 存档 → 加载 → 启动
    const romRes = await fetch(romUrl);
    if (!romRes.ok) throw new Error(`ROM 下载失败（HTTP ${romRes.status}）`);
    const rom = new Uint8Array(await romRes.arrayBuffer());
    await emu.loadRom(rom);

    if (saveUrl) {
      try {
        const saveRes = await fetch(saveUrl);
        if (saveRes.ok) emu.loadSave(new Uint8Array(await saveRes.arrayBuffer()));
      } catch {
        /* 无存档也能启动新游戏 */
      }
    }

    setReady(true);
    setStatus("运行中");
    const onKey = (e: KeyboardEvent, down: boolean) => {
      const action = NDS_KEY_MAP[e.code];
      if (!action) return;
      e.preventDefault();
      if (down) emu.pressButton(action);
      else emu.releaseButton(action);
    };
    window.addEventListener("keydown", (e) => onKey(e, true));
    window.addEventListener("keyup", (e) => onKey(e, false));
  }, [romUrl, saveUrl]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        await init();
      } catch (e) {
        if (cancelled) return;
        setStatus("启动失败");
        setMessage({ kind: "err", text: e instanceof Error ? e.message : "NDS 模拟器启动失败" });
      }
    })();
    return () => {
      cancelled = true;
      try {
        emuRef.current?.shutdown();
      } catch {
        /* ignore */
      }
    };
  }, [init]);

  const togglePause = () => {
    if (!emuRef.current || !ready) return;
    if (paused) emuRef.current.resume();
    else emuRef.current.pause();
    setPaused(!paused);
  };

  const syncSave = async () => {
    if (!emuRef.current || !saveId) return;
    try {
      const data = emuRef.current.getSave();
      if (!data) throw new Error("无法获取存档数据");
      const b64 = Buffer.from(data).toString("base64");
      const res = await syncSaveAction({ saveId, saveB64: b64 });
      const size = res.success ? ((res.data as { size?: number } | undefined)?.size ?? 0) : 0;
      setMessage(
        res.success
          ? { kind: "ok", text: `已同步（${size} 字节）` }
          : { kind: "err", text: res.error ?? "同步失败" },
      );
    } catch (e) {
      setMessage({ kind: "err", text: e instanceof Error ? e.message : "同步失败" });
    }
  };

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <div className="rounded-md border bg-background p-2">
        <canvas ref={topRef} width={256} height={192} className="mx-auto block" />
        <canvas ref={bottomRef} width={256} height={192} className="mx-auto block" />
      </div>

      <div className="flex items-center justify-center gap-2">
        <Button size="sm" variant="outline" disabled={!ready} onClick={togglePause}>
          {paused ? <Play className="size-4" /> : <Pause className="size-4" />}
          {paused ? "继续" : "暂停"}
        </Button>
        <Button size="sm" variant="outline" disabled={!ready || !saveId} onClick={syncSave}>
          <Save className="size-4" />
          同步存档
        </Button>
      </div>

      <p className="text-center text-sm text-muted-foreground">{status}</p>
      {message && (
        <p className={`flex items-center justify-center gap-1 text-sm ${message.kind === "ok" ? "text-success" : "text-destructive"}`}>
          {message.kind === "ok" ? <CheckCircle2 className="size-4" /> : <AlertCircle className="size-4" />}
          {message.text}
        </p>
      )}
      <p className="text-center text-xs text-muted-foreground">
        键盘：方向键移动 · Z=A · X=B · A=Y · S=X · Q=L · W=R · Enter=开始 · Backspace=选择
      </p>
    </div>
  );
}
