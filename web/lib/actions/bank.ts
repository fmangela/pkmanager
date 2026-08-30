// [P4] 银行 Server Actions（规范 B2 三步前置 + B3；设计见 docs/server-actions-design.md §1.2）
"use server";

import { z } from "zod";
import { updateTag } from "next/cache";
import type { ActionResult } from "@/app/actions/types";
import { requireUser, assertOwned, parse } from "@/lib/actions/guard";
import { TAGS } from "@/lib/cache-tags";
import { bankExtract, applySave, showdownExport } from "@/lib/sidecar";
import {
  listBankPokemon,
  getBankPokemon,
  createBankPokemon,
  deleteBankPokemon,
  getBankPkmByIds,
} from "@/lib/data/bank";
import { getSaveFileWithBytes, updateSaveBytes } from "@/lib/data/saves";
import { prisma } from "@/lib/prisma";

export type ActionState<T = unknown> = ActionResult<T>;

// ── 列表（Server Component 直接调用）──────────────────────
export async function listBank(opts: { species?: number; generation?: number; shinyOnly?: boolean; offset?: number; limit?: number } = {}) {
  const userId = await requireUser();
  return listBankPokemon(userId, opts);
}

// ── 详情 ─────────────────────────────────────────────────
export async function getBankDetail(id: string) {
  const userId = await requireUser();
  const row = await getBankPokemon(userId, id);
  if (!row) throw new Error("银行宝可梦不存在");
  return row;
}

// ── 从存档提取到银行（多槽位）─────────────────────────────
const extractSchema = z.object({
  saveId: z.string().uuid(),
  slots: z.array(z.object({ boxIndex: z.number().int().min(0).max(31), slotIndex: z.number().int().min(0).max(29) })).min(1).max(30),
});

export async function extractFromSaveAction(input: unknown): Promise<ActionState> {
  try {
    const userId = await requireUser();
    const { saveId, slots } = parse(extractSchema, input);
    await assertOwned(userId, "save", saveId);
    const save = await getSaveFileWithBytes(userId, saveId);
    if (!save) return { success: false, error: "存档不存在" };
    const saveB64 = Buffer.from(save.rawSaveData).toString("base64");

    let moved = 0;
    const failed: Array<{ boxIndex: number; slotIndex: number }> = [];
    for (const { boxIndex, slotIndex } of slots) {
      try {
        const { pkm_b64: pkmB64Raw, pokemon } = await bankExtract(saveB64, save.filename, boxIndex, slotIndex);
        // 空槽位 → bank.slotEmpty 异常
        await createBankPokemon({
          userId,
          species: pokemon.species,
          speciesName: pokemon.species_name ?? "未知",
          nickname: pokemon.nickname ?? null,
          level: pokemon.level ?? 1,
          nature: (pokemon.nature as number | undefined) ?? null,
          natureName: (pokemon.nature_name as string | undefined) ?? null,
          ability: (pokemon.ability as number | undefined) ?? null,
          abilityName: (pokemon.ability_name as string | undefined) ?? null,
          generation: save.generation,
          gameVersion: save.gameVersion ?? null,
          isShiny: (pokemon.is_shiny as boolean | undefined) ?? false,
          isEgg: (pokemon.is_egg as boolean | undefined) ?? false,
          pokemonJson: pokemon as unknown as import("@prisma/client").Prisma.InputJsonValue,
          pkmDataBase64: pkmB64Raw,
          source: "save",
          sourceSaveId: saveId,
        });
        moved++;
      } catch {
        failed.push({ boxIndex, slotIndex });
      }
    }
    updateTag(TAGS.bank);
    return { success: true, data: { moved, failed } };
  } catch (e) {
    console.error("[extractFromSave]", e);
    return { success: false, error: e instanceof Error ? e.message : "提取失败" };
  }
}

// ── 移入存档（先写存档后删银行——保持旧事务顺序）──────────────
const moveSchema = z.object({
  bankId: z.string().uuid(),
  saveId: z.string().uuid(),
  targetBoxIndex: z.number().int().min(0).max(31),
  targetSlotIndex: z.number().int().min(0).max(29),
});

export async function moveToSaveAction(input: unknown): Promise<ActionState> {
  try {
    const userId = await requireUser();
    const { bankId, saveId, targetBoxIndex, targetSlotIndex } = parse(moveSchema, input);
    await assertOwned(userId, "bank", bankId);
    await assertOwned(userId, "save", saveId);

    const bank = await getBankPokemon(userId, bankId);
    const save = await getSaveFileWithBytes(userId, saveId);
    if (!bank?.pkmDataBase64) return { success: false, error: "银行宝可梦数据缺失" };
    if (!save) return { success: false, error: "存档不存在" };

    // 1) 先写：sidecar 把 PKM 写入目标槽位
    const res = await applySave(Buffer.from(save.rawSaveData).toString("base64"), save.filename, {
      type: "write_slot",
      box_index: targetBoxIndex,
      slot_index: targetSlotIndex,
      pkm_b64: bank.pkmDataBase64,
    });
    if (!res.data_b64) return { success: false, error: "写入存档失败" };

    // 2+3) 回写字节 + 删除银行条目：同一事务（B9 多步写；sidecar HTTP 调用在事务外）
    const newBytes = Buffer.from(res.data_b64, "base64");
    await prisma.$transaction(async (tx) => {
      const ok = await updateSaveBytes(userId, saveId, new Uint8Array(newBytes), tx);
      if (!ok) throw new Error("存档回写失败");
      await deleteBankPokemon(userId, [bankId], tx);
    });

    updateTag(TAGS.bank);
    updateTag(TAGS.saves);
    updateTag(TAGS.save(saveId));
    return { success: true, data: { size: newBytes.length } };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "移入失败" };
  }
}

// ── 删除 ─────────────────────────────────────────────────
const deleteSchema = z.array(z.string().uuid()).min(1).max(200);

export async function deleteBankAction(ids: unknown): Promise<ActionState> {
  try {
    const userId = await requireUser();
    const list = parse(deleteSchema, ids);
    const count = await deleteBankPokemon(userId, list);
    updateTag(TAGS.bank);
    return { success: true, data: { count } };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "删除失败" };
  }
}

// ── 批量导出（Showdown 文本；zip 打包留 UI 层）──────────────
export async function exportBankAction(ids: unknown): Promise<ActionState> {
  try {
    const userId = await requireUser();
    const list = parse(deleteSchema, ids);
    const rows = await getBankPkmByIds(userId, list);
    const lines: string[] = [];
    for (const row of rows) {
      if (!row.pkmDataBase64) continue;
      try {
        const text = await showdownExport(row.pkmDataBase64);
        lines.push(text);
      } catch {
        // 单只失败跳过
      }
    }
    return { success: true, data: { text: lines.join("\n\n") } };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "导出失败" };
  }
}
