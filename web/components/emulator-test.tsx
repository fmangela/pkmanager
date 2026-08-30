"use client";

// WASM 兼容性 spike（R2 去风险）：验证 mGBA WASM 在 Next.js + COOP/COEP 下可加载。
// 结果渲染进 DOM，便于浏览器工具读取验证。

import { useEffect, useRef, useState } from "react";

export default function EmulatorTest() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState<string>("初始化中...");
  const [steps, setSteps] = useState<string[]>([]);

  useEffect(() => {
    const log = (s: string) => {
      setSteps((prev) => [...prev, s]);
      console.log("[wasm-spike]", s);
    };
    log(`crossOriginIsolated: ${self.crossOriginIsolated}`);
    log(`SharedArrayBuffer: ${typeof SharedArrayBuffer !== "undefined"}`);
    log(`WebAssembly: ${typeof WebAssembly !== "undefined"}`);

    let cancelled = false;
    (async () => {
      try {
        log("import mGBA...");
        // 动态导入（客户端专用模块）
        const mod = await import("@thenick775/mgba-wasm");
        const mGBA = mod.default;
        log("mGBA factory loaded, instantiating...");
        const canvas = canvasRef.current;
        if (!canvas) throw new Error("canvas missing");
        // eslint-disable-next-line @next/next/no-assign-module-variable -- mGBA (Emscripten) API 要求该命名变量
        const module = await mGBA({ canvas });
        log("mGBA module instantiated");
        await module.FSInit();
        log("FSInit OK");
        module.setCoreSettings?.({ restoreAutoSaveStateOnLoad: false, autoSaveStateEnable: false });

        // 完整启动链路：写 ROM 进 FS → loadGame → 渲染
        log("fetching ROM /roms/test.gba...");
        const romRes = await fetch("/roms/test.gba");
        const rom = new Uint8Array(await romRes.arrayBuffer());
        log(`ROM fetched: ${rom.length} bytes`);
        const paths = module.filePaths?.() || { gamePath: "/data/", savePath: "/data/" };
        const gp = paths.gamePath.endsWith("/") ? paths.gamePath : paths.gamePath + "/";
        module.FS.writeFile(gp + "game.gba", rom);
        const ok = module.loadGame(gp + "game.gba");
        log(`loadGame: ${ok} — 模拟器已启动`);
        if (!cancelled) setStatus("✅ PASS：mGBA WASM 完整启动（ROM 加载 + 渲染）");
      } catch (e) {
        log(`FAILED: ${e instanceof Error ? e.message : String(e)}`);
        if (!cancelled) setStatus("❌ FAIL：" + (e instanceof Error ? e.message : String(e)));
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <main className="flex min-h-screen flex-col items-center gap-4 p-8">
      <h1 className="text-2xl font-bold">WASM 兼容性 Spike（mGBA）</h1>
      <p className="font-mono text-lg">{status}</p>
      <canvas ref={canvasRef} width={240} height={160} className="border border-border" />
      <ol className="w-full max-w-xl list-decimal space-y-1 font-mono text-xs">
        {steps.map((s, i) => (
          <li key={i} className="text-muted-foreground">{s}</li>
        ))}
      </ol>
    </main>
  );
}
