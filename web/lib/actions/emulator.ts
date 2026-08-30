// [P4] 模拟器 Server Actions（存档同步回写；B2 + B3）
"use server";

import { z } from "zod";
import { updateTag } from "next/cache";
import type { ActionResult } from "@/app/actions/types";
import { requireUser, assertOwned, parse } from "@/lib/actions/guard";
import { TAGS } from "@/lib/cache-tags";
import { emuSyncValidate } from "@/lib/sidecar";
import { getSaveFileWithBytes, updateSaveBytes } from "@/lib/data/saves";

export type ActionState<T = unknown> = ActionResult<T>;

const syncSchema = z.object({
  saveId: z.string().uuid(),
  saveB64: z.string().min(1),
});

/** 模拟器保存 → 校验（emuSyncValidate）→ 回写存档字节 */
export async function syncSaveAction(input: unknown): Promise<ActionState> {
  try {
    const { saveId, saveB64 } = parse(syncSchema, input);
    const userId = await requireUser();
    await assertOwned(userId, "save", saveId);
    const save = await getSaveFileWithBytes(userId, saveId);
    if (!save) return { success: false, error: "存档不存在" };

    // 引擎侧校验（字节可解析 + 世代一致）
    const res = await emuSyncValidate(saveB64, save.filename);
    if (!res.valid) return { success: false, error: "存档校验未通过（可能不是有效的游戏存档）" };

    const bytes = Buffer.from(saveB64, "base64");
    await updateSaveBytes(userId, saveId, new Uint8Array(bytes));
    updateTag(TAGS.saves);
    updateTag(TAGS.save(saveId));
    return { success: true, data: { size: bytes.length, generation: res.generation, pokemonCount: res.pokemon_count } };
  } catch (e) {
    console.error("[syncSave]", e);
    return { success: false, error: e instanceof Error ? e.message : "同步失败" };
  }
}
