// [P4] 配信 Wonder Card Server Actions（B2 + B3；设计见 docs/server-actions-design.md §1.3）
"use server";

import { z } from "zod";
import { updateTag } from "next/cache";
import type { ActionResult } from "@/app/actions/types";
import { requireUser, assertOwned, parse } from "@/lib/actions/guard";
import { TAGS } from "@/lib/cache-tags";
import { wcInject, wcSlots, wcRemove, wcClear } from "@/lib/sidecar";
import { listWonderCards, getWonderCardWithData } from "@/lib/data/wondercards";
import { getSaveFileWithBytes, updateSaveBytes } from "@/lib/data/saves";

export type ActionState<T = unknown> = ActionResult<T>;

// ── 可注入卡列表（DB 索引表，按 gameVersion/language 过滤）─────
export async function listAvailableCards(saveId: string, language?: string) {
  const userId = await requireUser();
  await assertOwned(userId, "save", saveId);
  const save = await getSaveFileWithBytes(userId, saveId);
    if (!save) throw new Error("存档不存在");
  // 存档 gameVersion → 文件名 gameTag（复用侧边契约 §2.4：先按世代粗筛，UI 层可再按版本过滤）
  const gameVersionTag = save.gameVersion != null ? String(save.gameVersion) : undefined;
  const { rows } = await listWonderCards({
    ...(gameVersionTag ? {} : {}), // 世代映射后续细化；先全量 + language
    ...(language ? { language } : {}),
    limit: 200,
  });
  return rows;
}

// ── 已注入槽位（引擎读存档）────────────────────────────────
export async function listInjectedCards(saveId: string) {
  const userId = await requireUser();
  await assertOwned(userId, "save", saveId);
  const save = await getSaveFileWithBytes(userId, saveId);
    if (!save) throw new Error("存档不存在");
  return wcSlots(Buffer.from(save.rawSaveData).toString("base64"), save.filename);
}

// ── 注入 ─────────────────────────────────────────────────
const injectSchema = z.object({
  saveId: z.string().uuid(),
  cardId: z.string().uuid(),
  slot: z.number().int().min(0).max(7).optional(),
});

export async function injectCardAction(input: unknown): Promise<ActionState> {
  try {
    const userId = await requireUser();
    const { saveId, cardId, slot } = parse(injectSchema, input);
    await assertOwned(userId, "save", saveId);

    const save = await getSaveFileWithBytes(userId, saveId);
    const card = await getWonderCardWithData(cardId);
    if (!save) return { success: false, error: "存档不存在" };
    if (!card?.rawData) return { success: false, error: "配信卡不存在" };

    const res = await wcInject({
      saveB64: Buffer.from(save.rawSaveData).toString("base64"),
      filename: save.filename,
      wcRawB64: Buffer.from(card.rawData).toString("base64"),
      cardType: card.cardType,
      gameVersion: card.gameVersion,
      slot,
    });
    if (!res.data_b64) return { success: false, error: "注入失败" };

    await updateSaveBytes(userId, saveId, new Uint8Array(Buffer.from(res.data_b64, "base64")));
    updateTag(TAGS.saves);
    updateTag(TAGS.save(saveId));
    return { success: true, data: { slot: res.dto ? null : null } };
  } catch (e) {
    console.error("[injectCard]", e);
    return { success: false, error: e instanceof Error ? e.message : "注入失败" };
  }
}

// ── 移除槽位 ─────────────────────────────────────────────
const slotSchema = z.object({ saveId: z.string().uuid(), slot: z.number().int().min(0).max(7) });

export async function removeCardAction(input: unknown): Promise<ActionState> {
  try {
    const userId = await requireUser();
    const { saveId, slot } = parse(slotSchema, input);
    await assertOwned(userId, "save", saveId);
    const save = await getSaveFileWithBytes(userId, saveId);
    if (!save) return { success: false, error: "存档不存在" };

    const res = await wcRemove(Buffer.from(save.rawSaveData).toString("base64"), save.filename, slot);
    if (!res.data_b64) return { success: false, error: "移除失败" };
    await updateSaveBytes(userId, saveId, new Uint8Array(Buffer.from(res.data_b64, "base64")));
    updateTag(TAGS.saves);
    updateTag(TAGS.save(saveId));
    return { success: true, data: null };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "移除失败" };
  }
}

// ── 清空全部 ─────────────────────────────────────────────
export async function clearCardsAction(saveId: string): Promise<ActionState> {
  try {
    const userId = await requireUser();
    await assertOwned(userId, "save", saveId);
    const save = await getSaveFileWithBytes(userId, saveId);
    if (!save) return { success: false, error: "存档不存在" };

    const res = await wcClear(Buffer.from(save.rawSaveData).toString("base64"), save.filename);
    if (!res.data_b64) return { success: false, error: "清空失败" };
    await updateSaveBytes(userId, saveId, new Uint8Array(Buffer.from(res.data_b64, "base64")));
    updateTag(TAGS.saves);
    updateTag(TAGS.save(saveId));
    return { success: true, data: null };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "清空失败" };
  }
}
