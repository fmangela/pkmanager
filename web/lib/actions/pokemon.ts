// [P4] 宝可梦编辑 Server Actions（validate/auto-fix/evolve/export；B2 + B3）
"use server";

import { z } from "zod";
import { updateTag } from "next/cache";
import type { ActionResult } from "@/app/actions/types";
import { requireUser, assertOwned, parse } from "@/lib/actions/guard";
import { TAGS } from "@/lib/cache-tags";
import { validatePkm, autoFix, evolve, showdownExport, evolutions, applySave, legalizeShowdown, editPkm, searchEncounters, applyEncounter } from "@/lib/sidecar";
import { getSaveFileWithBytes, updateSaveBytes } from "@/lib/data/saves";

export type ActionState<T = unknown> = ActionResult<T>;

// ── 合法性校验 ───────────────────────────────────────────
export async function validatePkmAction(pkmB64: string) {
  const userId = await requireUser();
  void userId;
  return validatePkm(pkmB64);
}

// ── 进化路径（只读查询：弹窗「进化」候选；禁止客户端直连 sidecar）──────
export async function evolutionsAction(pkmB64: string) {
  const userId = await requireUser();
  void userId;
  return evolutions(pkmB64);
}

// ── Showdown 导出 ────────────────────────────────────────
export async function exportShowdownAction(pkmB64: string): Promise<string> {
  await requireUser();
  return showdownExport(pkmB64);
}

// ── 进化（sidecar evolve 直接写档并返回新字节）──────────────
const evolveSchema = z.object({
  saveId: z.string().uuid(),
  pkmB64: z.string().min(1),
  boxIndex: z.number().int().min(0).max(31),
  slotIndex: z.number().int().min(0).max(29),
  isParty: z.boolean().default(false),
  targetSpecies: z.number().int().min(1).max(1025),
  targetForm: z.number().int().min(0).optional(),
});

export async function evolvePkmAction(input: unknown): Promise<ActionState> {
  try {
    const p = parse(evolveSchema, input);
    const userId = await requireUser();
    await assertOwned(userId, "save", p.saveId);
    const save = await getSaveFileWithBytes(userId, p.saveId);
    if (!save) return { success: false, error: "存档不存在" };

    const res = (await evolve({
      pkmB64: p.pkmB64,
      saveB64: Buffer.from(save.rawSaveData).toString("base64"),
      filename: save.filename,
      targetSpecies: p.targetSpecies,
      targetForm: p.targetForm,
      boxIndex: p.boxIndex,
      slotIndex: p.slotIndex,
      isParty: p.isParty,
    })) as { data_b64?: string; dto?: unknown };

    if (!res.data_b64) return { success: false, error: "进化失败（无结果字节）" };
    await updateSaveBytes(userId, p.saveId, new Uint8Array(Buffer.from(res.data_b64, "base64")));
    updateTag(TAGS.saves);
    updateTag(TAGS.save(p.saveId));
    return { success: true, data: res };
  } catch (e) {
    console.error("[evolvePkm]", e);
    return { success: false, error: e instanceof Error ? e.message : "进化失败" };
  }
}

// ── 自动修复合法性（auto-fix → 修复后 PKM 写回槽位）─────────
const autoFixSchema = z.object({
  saveId: z.string().uuid(),
  pkmB64: z.string().min(1),
  boxIndex: z.number().int().min(0).max(31),
  slotIndex: z.number().int().min(0).max(29),
  isParty: z.boolean().default(false),
});

export async function autoFixPkmAction(input: unknown): Promise<ActionState> {
  try {
    const p = parse(autoFixSchema, input);
    const userId = await requireUser();
    await assertOwned(userId, "save", p.saveId);
    const save = await getSaveFileWithBytes(userId, p.saveId);
    if (!save) return { success: false, error: "存档不存在" };

    const result = (await autoFix(
      { pkm_data_base64: p.pkmB64 },
      Buffer.from(save.rawSaveData).toString("base64"),
    )) as { fixed?: boolean; pkm_data_base64?: string | null; applied_fixes?: string[]; failed_fixes?: string[] };

    if (!result.fixed || !result.pkm_data_base64) {
      return {
        success: false,
        error:
          (result.failed_fixes ?? []).join("; ") || "无需修复或无法修复（该宝可梦可能已合法）",
      };
    }

    // 修复后的 PKM 写回槽位
    const writeRes = await applySave(Buffer.from(save.rawSaveData).toString("base64"), save.filename, p.isParty
      ? { type: "write_party", slot_index: p.slotIndex, pkm_b64: result.pkm_data_base64 }
      : { type: "write_slot", box_index: p.boxIndex, slot_index: p.slotIndex, pkm_b64: result.pkm_data_base64 });
    if (!writeRes.data_b64) return { success: false, error: "写回失败" };
    await updateSaveBytes(userId, p.saveId, new Uint8Array(Buffer.from(writeRes.data_b64, "base64")));
    updateTag(TAGS.saves);
    updateTag(TAGS.save(p.saveId));
    return { success: true, data: { appliedFixes: result.applied_fixes ?? [] } };
  } catch (e) {
    console.error("[autoFixPkm]", e);
    return { success: false, error: e instanceof Error ? e.message : "自动修复失败" };
  }
}

// ── Showdown 导入（文本 → 合法 PKM → 写入槽位）──────────────
const importSchema = z.object({
  saveId: z.string().uuid(),
  showdownText: z.string().min(1).max(8000),
  boxIndex: z.number().int().min(0).max(31),
  slotIndex: z.number().int().min(0).max(29),
  isParty: z.boolean().default(false),
});

export async function importShowdownAction(input: unknown): Promise<ActionState> {
  try {
    const p = parse(importSchema, input);
    const userId = await requireUser();
    await assertOwned(userId, "save", p.saveId);
    const save = await getSaveFileWithBytes(userId, p.saveId);
    if (!save) return { success: false, error: "存档不存在" };

    const result = (await legalizeShowdown(
      { showdown_text: p.showdownText, target_game_version: save.gameVersion ?? 0 },
      Buffer.from(save.rawSaveData).toString("base64"),
    )) as { success?: boolean; pkm_data_base64?: string | null; error?: string | null };

    if (!result.success || !result.pkm_data_base64) {
      return { success: false, error: result.error ?? "生成失败（可能是非法组合）" };
    }

    const writeRes = await applySave(Buffer.from(save.rawSaveData).toString("base64"), save.filename, p.isParty
      ? { type: "write_party", slot_index: p.slotIndex, pkm_b64: result.pkm_data_base64 }
      : { type: "write_slot", box_index: p.boxIndex, slot_index: p.slotIndex, pkm_b64: result.pkm_data_base64 });
    if (!writeRes.data_b64) return { success: false, error: "写入槽位失败" };
    await updateSaveBytes(userId, p.saveId, new Uint8Array(Buffer.from(writeRes.data_b64, "base64")));
    updateTag(TAGS.saves);
    updateTag(TAGS.save(p.saveId));
    return { success: true, data: null };
  } catch (e) {
    console.error("[importShowdown]", e);
    return { success: false, error: e instanceof Error ? e.message : "导入失败" };
  }
}

// ── 单只字段级编辑（深编辑：/v1/pkm/edit → 写回槽位）──
const saveEditsSchema = z.object({
  saveId: z.string().uuid(),
  pkmB64: z.string().min(1),
  boxIndex: z.number().int().min(0).max(31),
  slotIndex: z.number().int().min(0).max(29),
  isParty: z.boolean().default(false),
  edits: z.record(z.string(), z.unknown()),
});

export async function savePkmEditsAction(input: unknown): Promise<ActionState> {
  try {
    const p = parse(saveEditsSchema, input);
    const userId = await requireUser();
    await assertOwned(userId, "save", p.saveId);
    const save = await getSaveFileWithBytes(userId, p.saveId);
    if (!save) return { success: false, error: "存档不存在" };

    const res = (await editPkm(p.pkmB64, p.edits)) as { pkm_b64?: string; pokemon?: unknown };
    if (!res.pkm_b64) return { success: false, error: "编辑失败（无结果字节）" };

    const writeRes = await applySave(Buffer.from(save.rawSaveData).toString("base64"), save.filename, p.isParty
      ? { type: "write_party", slot_index: p.slotIndex, pkm_b64: res.pkm_b64 }
      : { type: "write_slot", box_index: p.boxIndex, slot_index: p.slotIndex, pkm_b64: res.pkm_b64 });
    if (!writeRes.data_b64) return { success: false, error: "写回槽位失败" };
    await updateSaveBytes(userId, p.saveId, new Uint8Array(Buffer.from(writeRes.data_b64, "base64")));
    updateTag(TAGS.saves);
    updateTag(TAGS.save(p.saveId));
    return { success: true, data: { pkmB64: res.pkm_b64, pokemon: res.pokemon ?? null } };
  } catch (e) {
    console.error("[savePkmEdits]", e);
    return { success: false, error: e instanceof Error ? e.message : "保存编辑失败" };
  }
}

// ── 合法遭遇（相遇 tab：搜索 → 应用到当前宝可梦，写回槽位）──
const encSearchSchema = z.object({
  saveId: z.string().uuid(),
  species: z.number().int().min(1).max(1025),
  form: z.number().int().min(0).optional(),
  levelMin: z.number().int().min(1).optional(),
  levelMax: z.number().int().min(1).max(100).optional(),
});

export async function encounterSearchAction(input: unknown): Promise<ActionState> {
  try {
    const p = parse(encSearchSchema, input);
    const userId = await requireUser();
    await assertOwned(userId, "save", p.saveId);
    const save = await getSaveFileWithBytes(userId, p.saveId);
    if (!save) return { success: false, error: "存档不存在" };
    const saveB64 = Buffer.from(save.rawSaveData).toString("base64");
    const request: Record<string, unknown> = {
      species: p.species,
      form: p.form ?? 0,
    };
    if (p.levelMin != null) request.level_min = p.levelMin;
    if (p.levelMax != null) request.level_max = p.levelMax;
    const res = (await searchEncounters(request, saveB64)) as {
      total_count?: number;
      items?: Array<Record<string, unknown>>;
    };
    return { success: true, data: { totalCount: res.total_count ?? 0, items: res.items ?? [] } };
  } catch (e) {
    console.error("[encounterSearch]", e);
    return { success: false, error: e instanceof Error ? e.message : "遭遇搜索失败" };
  }
}

const encApplySchema = z.object({
  saveId: z.string().uuid(),
  pkmB64: z.string().min(1),
  recomputeToken: z.string().min(1),
  boxIndex: z.number().int().min(0).max(31),
  slotIndex: z.number().int().min(0).max(29),
  isParty: z.boolean().default(false),
});

export async function applyEncounterAction(input: unknown): Promise<ActionState> {
  try {
    const p = parse(encApplySchema, input);
    const userId = await requireUser();
    await assertOwned(userId, "save", p.saveId);
    const save = await getSaveFileWithBytes(userId, p.saveId);
    if (!save) return { success: false, error: "存档不存在" };
    const saveB64 = Buffer.from(save.rawSaveData).toString("base64");
    const result = (await applyEncounter(
      {
        recompute_token: p.recomputeToken,
        pkm_data_base64: p.pkmB64,
        edit_snapshot: {},
      },
      saveB64,
    )) as {
      success?: boolean;
      error?: string | null;
      pokemon?: { pkm_data_base64?: string } | null;
      applied_fields?: string[];
    };
    if (!result.success || !result.pokemon?.pkm_data_base64) {
      return { success: false, error: result.error ?? "应用遭遇失败" };
    }
    const newB64 = result.pokemon.pkm_data_base64;
    const writeRes = await applySave(saveB64, save.filename, p.isParty
      ? { type: "write_party", slot_index: p.slotIndex, pkm_b64: newB64 }
      : { type: "write_slot", box_index: p.boxIndex, slot_index: p.slotIndex, pkm_b64: newB64 });
    if (!writeRes.data_b64) return { success: false, error: "写回槽位失败" };
    await updateSaveBytes(userId, p.saveId, new Uint8Array(Buffer.from(writeRes.data_b64, "base64")));
    updateTag(TAGS.saves);
    updateTag(TAGS.save(p.saveId));
    return { success: true, data: { appliedFields: result.applied_fields ?? [] } };
  } catch (e) {
    console.error("[applyEncounter]", e);
    return { success: false, error: e instanceof Error ? e.message : "应用遭遇失败" };
  }
}
