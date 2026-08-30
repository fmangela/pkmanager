// [P4] 编辑器读写 Server Actions（训练家/背包；sidecar apply 读取/写入闭环，B2 + B3）
"use server";

import { z } from "zod";
import { updateTag } from "next/cache";
import type { ActionResult } from "@/app/actions/types";
import { requireUser, assertOwned, parse } from "@/lib/actions/guard";
import { TAGS } from "@/lib/cache-tags";
import { applySave, type BagDto, type TrainerInfoDto } from "@/lib/sidecar";
import { getSaveFileWithBytes, updateSaveBytes } from "@/lib/data/saves";

export type ActionState<T = unknown> = ActionResult<T>;

// ── 读取（无字节变更；sidecar apply get_* 只读分支）─────────
export async function getTrainerAction(saveId: string): Promise<ActionState<TrainerInfoDto>> {
  const userId = await requireUser();
  await assertOwned(userId, "save", saveId);
  const save = await getSaveFileWithBytes(userId, saveId);
  if (!save) return { success: false, error: "存档不存在" };
  const res = await applySave(Buffer.from(save.rawSaveData).toString("base64"), save.filename, { type: "get_trainer" });
  if (!res.trainer) return { success: false, error: "读取训练家信息失败" };
  return { success: true, data: res.trainer };
}

export async function getBagAction(saveId: string): Promise<ActionState<BagDto>> {
  const userId = await requireUser();
  await assertOwned(userId, "save", saveId);
  const save = await getSaveFileWithBytes(userId, saveId);
  if (!save) return { success: false, error: "存档不存在" };
  const res = await applySave(Buffer.from(save.rawSaveData).toString("base64"), save.filename, { type: "get_bag" });
  if (!res.bag) return { success: false, error: "读取背包失败" };
  return { success: true, data: res.bag };
}

// ── 保存（sidecar 改字节 → 回写）──────────────────────────
export async function saveTrainerAction(input: unknown): Promise<ActionState> {
  try {
    const { saveId, trainer } = z
      .object({ saveId: z.string().uuid(), trainer: z.record(z.string(), z.unknown()) })
      .parse(input as { saveId: string; trainer: Record<string, unknown> });
    const userId = await requireUser();
    await assertOwned(userId, "save", saveId);
    const save = await getSaveFileWithBytes(userId, saveId);
    if (!save) return { success: false, error: "存档不存在" };

    // 字段白名单（只透传引擎认识的字段，防注入）
    const whitelist = ["ot", "money", "coins", "bp", "played_hours", "played_minutes", "played_seconds", "language", "gender"];
    const clean: Record<string, unknown> = {};
    for (const k of whitelist) if (trainer[k] !== undefined) clean[k] = trainer[k];

    const res = await applySave(Buffer.from(save.rawSaveData).toString("base64"), save.filename, {
      type: "save_trainer",
      trainer: clean as unknown as TrainerInfoDto,
    });
    if (!res.data_b64) return { success: false, error: "保存失败" };
    await updateSaveBytes(userId, saveId, new Uint8Array(Buffer.from(res.data_b64, "base64")));
    updateTag(TAGS.saves);
    updateTag(TAGS.save(saveId));
    return { success: true, data: null };
  } catch (e) {
    console.error("[saveTrainer]", e);
    return { success: false, error: e instanceof Error ? e.message : "保存失败" };
  }
}

// 背包保存：全量 pouches 透传（sidecar 引擎按 pouch 类型处理）
export async function saveBagAction(input: unknown): Promise<ActionState> {
  try {
    const { saveId, bag } = z
      .object({ saveId: z.string().uuid(), bag: z.record(z.string(), z.unknown()) })
      .parse(input as { saveId: string; bag: Record<string, unknown> });
    const userId = await requireUser();
    await assertOwned(userId, "save", saveId);
    const save = await getSaveFileWithBytes(userId, saveId);
    if (!save) return { success: false, error: "存档不存在" };

    const res = await applySave(Buffer.from(save.rawSaveData).toString("base64"), save.filename, {
      type: "save_bag",
      bag: bag as unknown as BagDto,
    });
    if (!res.data_b64) return { success: false, error: "保存失败" };
    await updateSaveBytes(userId, saveId, new Uint8Array(Buffer.from(res.data_b64, "base64")));
    updateTag(TAGS.saves);
    updateTag(TAGS.save(saveId));
    return { success: true, data: null };
  } catch (e) {
    console.error("[saveBag]", e);
    return { success: false, error: e instanceof Error ? e.message : "保存失败" };
  }
}

// ── 图鉴 ─────────────────────────────────────────────────
export async function getPokedexAction(saveId: string) {
  const userId = await requireUser();
  await assertOwned(userId, "save", saveId);
  const save = await getSaveFileWithBytes(userId, saveId);
  if (!save) return { success: false, error: "存档不存在" } as ActionState<unknown>;
  const res = await applySave(Buffer.from(save.rawSaveData).toString("base64"), save.filename, { type: "get_pokedex" });
  if (!res.pokedex) return { success: false, error: "读取图鉴失败" } as ActionState<unknown>;
  return { success: true, data: res.pokedex } as ActionState<unknown>;
}

export async function savePokedexAction(input: unknown): Promise<ActionState> {
  try {
    const { saveId, pokedex } = z
      .object({ saveId: z.string().uuid(), pokedex: z.record(z.string(), z.unknown()) })
      .parse(input as { saveId: string; pokedex: Record<string, unknown> });
    const userId = await requireUser();
    await assertOwned(userId, "save", saveId);
    const save = await getSaveFileWithBytes(userId, saveId);
    if (!save) return { success: false, error: "存档不存在" };
    const res = await applySave(Buffer.from(save.rawSaveData).toString("base64"), save.filename, {
      type: "save_pokedex",
      pokedex: pokedex as unknown as import("@/lib/sidecar").PokedexDto,
    });
    if (!res.data_b64) return { success: false, error: "保存失败" };
    await updateSaveBytes(userId, saveId, new Uint8Array(Buffer.from(res.data_b64, "base64")));
    updateTag(TAGS.saves);
    updateTag(TAGS.save(saveId));
    return { success: true, data: null };
  } catch (e) {
    console.error("[savePokedex]", e);
    return { success: false, error: e instanceof Error ? e.message : "保存失败" };
  }
}

const batchActionSchema = z.enum(["seenAll", "caughtAll", "clearAll"]);

export async function batchPokedexAction(saveId: string, action: string): Promise<ActionState> {
  try {
    const a = parse(batchActionSchema, action);
    const userId = await requireUser();
    await assertOwned(userId, "save", saveId);
    const save = await getSaveFileWithBytes(userId, saveId);
    if (!save) return { success: false, error: "存档不存在" };
    const res = await applySave(Buffer.from(save.rawSaveData).toString("base64"), save.filename, {
      type: "batch_pokedex",
      action: a,
    });
    if (!res.data_b64) return { success: false, error: "操作失败" };
    await updateSaveBytes(userId, saveId, new Uint8Array(Buffer.from(res.data_b64, "base64")));
    updateTag(TAGS.saves);
    updateTag(TAGS.save(saveId));
    return { success: true, data: { seen: res.pokedex?.seen_count, caught: res.pokedex?.caught_count } };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "操作失败" };
  }
}

// ── 世代工具 ─────────────────────────────────────────────
export async function getGenToolsAction(saveId: string): Promise<ActionState<unknown>> {
  const userId = await requireUser();
  await assertOwned(userId, "save", saveId);
  const save = await getSaveFileWithBytes(userId, saveId);
  if (!save) return { success: false, error: "存档不存在" };
  const res = await applySave(Buffer.from(save.rawSaveData).toString("base64"), save.filename, { type: "get_gen_tools" });
  if (!res.gen_tools) return { success: false, error: "读取世代工具失败" };
  return { success: true, data: res.gen_tools };
}

export async function saveGenToolsAction(input: unknown): Promise<ActionState> {
  try {
    const { saveId, genTools } = z
      .object({ saveId: z.string().uuid(), genTools: z.record(z.string(), z.unknown()) })
      .parse(input as { saveId: string; genTools: Record<string, unknown> });
    const userId = await requireUser();
    await assertOwned(userId, "save", saveId);
    const save = await getSaveFileWithBytes(userId, saveId);
    if (!save) return { success: false, error: "存档不存在" };
    const res = await applySave(Buffer.from(save.rawSaveData).toString("base64"), save.filename, {
      type: "save_gen_tools",
      gen_tools: genTools as unknown as import("@/lib/sidecar").GenToolsDto,
    });
    if (!res.data_b64) return { success: false, error: "保存失败" };
    await updateSaveBytes(userId, saveId, new Uint8Array(Buffer.from(res.data_b64, "base64")));
    updateTag(TAGS.saves);
    updateTag(TAGS.save(saveId));
    return { success: true, data: null };
  } catch (e) {
    console.error("[saveGenTools]", e);
    return { success: false, error: e instanceof Error ? e.message : "保存失败" };
  }
}
