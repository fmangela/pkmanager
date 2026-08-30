"use client";

// [P4] GBA 模拟器播放器（mGBA WASM：ROM + 存档加载、键盘、控制、存档同步回写）
// 集成模式复用 Round 11 R2 spike 验证的路径（COOP/COEP 头已配）
import { useCallback, useEffect, useRef, useState } from "react";
import { syncSaveAction } from "@/app/actions/emulator";
import { Button } from "@/components/ui/button";
import { AlertCircle, CheckCircle2, Pause, Play, RotateCcw, Save, Volume2, VolumeX } from "lucide-react";

const KEY_MAP: Record<string, string> = {
  KeyZ: "A", KeyX: "B", KeyA: "L", KeyS: "R",
  Enter: "Start", Backspace: "Select",
  ArrowUp: "Up", ArrowDown: "Down", ArrowLeft: "Left", ArrowRight: "Right",
};

interface MGBAHandle {
  FSInit: () => Promise<void>;
  setCoreSettings?: (s: unknown) => void;
  filePaths?: () => { gamePath: string; savePath: string };
  FS: { writeFile: (p: string, d: Uint8Array) => void };
  loadGame: (p: string) => boolean;
  buttonPress: (n: string) => void;
  buttonUnpress: (n: string) => void;
  pauseGame?: () => void;
  resumeGame?: () => void;
  setVolume?: (v: number) => void;
  quickReload?: () => void;
  getSave?: () => Uint8Array | null;
  shutdown?: () => void;
}

export function GbaEmulatorPlayer({ romUrl, saveUrl, saveId }: { romUrl: string; saveUrl: string | null; saveId: string | null }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const moduleRef = useRef<MGBAHandle | null>(null);
  const [status, setStatus] = useState("加载 mGBA 模块...");
  const [ready, setReady] = useState(false);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(false);
  const [message, setMessage] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  const init = useCallback(async () => {
    const mod = (await import("@thenick775/mgba-wasm")).default;
    // eslint-disable-next-line @next/next/no-assign-module-variable -- mGBA (Emscripten) API 要求该命名变量
    const module = await mod({ canvas: canvasRef.current! });
    await module.FSInit();
    module.setCoreSettings?.({ restoreAutoSaveStateOnLoad: false, autoSaveStateEnable: false });
    moduleRef.current = module as unknown as MGBAHandle;

      const paths = module.filePaths?.() || { gamePath: "/data/", savePath: "/data/" };
      const gp = paths.gamePath.endsWith("/") ? paths.gamePath : paths.gamePath + "/";
      const sp = paths.savePath.endsWith("/") ? paths.savePath : paths.savePath + "/";

      setStatus("下载 ROM...");
      const romRes = await fetch(romUrl);
      if (!romRes.ok) throw new Error(`ROM 下载失败（HTTP ${romRes.status}）`);
      const rom = new Uint8Array(await romRes.arrayBuffer());
      module.FS.writeFile(gp + "game.gba", rom);

      if (saveUrl) {
        setStatus("加载存档...");
        const saveRes = await fetch(saveUrl);
        if (saveRes.ok) {
          const save = new Uint8Array(await saveRes.arrayBuffer());
          module.FS.writeFile(sp + "game.sav", save);
        }
      }

      setStatus("启动游戏...");
      module.loadGame(gp + "game.gba");
      setReady(true);
      setStatus("运行中");
      const onKey = (e: KeyboardEvent, down: boolean) => {
        const action = KEY_MAP[e.code];
        if (!action) return;
        e.preventDefault();
        if (down) module.buttonPress(action);
        else module.buttonUnpress(action);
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
        setMessage({ kind: "err", text: e instanceof Error ? e.message : "模拟器启动失败" });
      }
    })();
    return () => {
      cancelled = true;
      try {
        moduleRef.current?.shutdown?.();
      } catch {
        /* ignore */
      }
    };
  }, [init]);

  const togglePause = () => {
    if (!moduleRef.current || !ready) return;
    if (paused) moduleRef.current.resumeGame?.();
    else moduleRef.current.pauseGame?.();
    setPaused(!paused);
  };

  const syncSave = async () => {
    if (!moduleRef.current || !saveId) return;
    try {
      const data = moduleRef.current.getSave?.();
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
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="rounded-md border bg-background p-2">
        <canvas ref={canvasRef} width={480} height={320} className="mx-auto block" />
      </div>

      <div className="flex items-center justify-center gap-2">
        <Button size="sm" variant="outline" disabled={!ready} onClick={togglePause}>
          {paused ? <Play className="size-4" /> : <Pause className="size-4" />}
          {paused ? "继续" : "暂停"}
        </Button>
        <Button size="sm" variant="outline" disabled={!ready} onClick={() => moduleRef.current?.quickReload?.()}>
          <RotateCcw className="size-4" />
          重置
        </Button>
        <Button size="sm" variant="outline" disabled={!ready || !saveId} onClick={syncSave}>
          <Save className="size-4" />
          同步存档
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            if (!moduleRef.current || !ready) return;
            setMuted(!muted);
            moduleRef.current.setVolume?.(muted ? 1 : 0);
          }}
        >
          {muted ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}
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
        键盘：方向键移动 · Z=A · X=B · A=L · S=R · Enter=开始 · Backspace=选择
      </p>
    </div>
  );
}
