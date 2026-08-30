// [P4] 存档 Server Actions（规范 B2 三步前置 + B3；设计见 docs/server-actions-design.md §1.1）
"use server";

import { z } from "zod";
import { updateTag } from "next/cache";
import type { ActionResult } from "@/app/actions/types";
import { requireUser, assertOwned, parse, sanitize } from "@/lib/actions/guard";
import { TAGS } from "@/lib/cache-tags";
import { parseSave, applySave, type SaveEdit } from "@/lib/sidecar";
import {
  listSaveFiles,
  getSaveFileWithBytes,
  updateSaveBytes,
  deleteSaveFile,
  createBackup,
  listBackups,
  getBackupBytes,
} from "@/lib/data/saves";
import { prisma } from "@/lib/prisma";

// ── 类型 ────────────────────────────────────────────────
export interface SaveListRow {
  id: string;
  filename: string;
  fileSize: number;
  generation: number;
  gameVersion: number | null;
  trainerName: string | null;
  trainerId: number | null;
  playTime: number;
  boxCount: number;
  pokemonCount: number;
  isModified: boolean;
  updatedAt: Date;
  createdAt: Date;
}

export type ActionState<T = unknown> = ActionResult<T>;

// ── 列表（Server Component 直接调用）──────────────────────
export async function listSaves(): Promise<SaveListRow[]> {
  const userId = await requireUser();
  return listSaveFiles(userId);
}

// ── 详情（parse 全量：boxes + party）───────────────────────
export async function getSaveDetail(id: string) {
  const userId = await requireUser();
  const row = await getSaveFileWithBytes(userId, id);
  if (!row) throw new Error("存档不存在");
  const parsed = await parseSave(Buffer.from(row.rawSaveData).toString("base64"), row.filename);
  return { id: row.id, ...parsed };
}

// ── 上传（multipart File → sidecar 校验 → 入库）────────────
const uploadSchema = z.object({ filename: z.string().min(1).max(255) });

export async function uploadSaveAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const userId = await requireUser();
    const file = formData.get("file");
    if (!(file instanceof File) || file.size === 0) return { success: false, error: "请选择存档文件" };
    const parsedName = parse(uploadSchema, { filename: sanitize(file.name, 255) });

    // 上限保护（常见存档 < 8MB；上限 64MB）
    if (file.size > 64 * 1024 * 1024) return { success: false, error: "文件过大（上限 64MB）" };

    const bytes = new Uint8Array(await file.arrayBuffer());
    const d = await parseSave(Buffer.from(bytes).toString("base64"), parsedName.filename);

    const created = await prisma.saveFile.create({
      data: {
        userId,
        filename: parsedName.filename,
        fileSize: BigInt(bytes.byteLength),
        generation: d.generation,
        gameVersion: d.game_version ?? null,
        trainerName: d.trainer_name ?? null,
        trainerId: (d.trainer_id as number | null | undefined) ?? null,
        secretId: (d.secret_id as number | null | undefined) ?? null,
        playTime: (d.play_time as number) ?? 0,
        boxCount: d.box_count ?? 0,
        pokemonCount: d.pokemon_count ?? 0,
        isValidSave: true,
        rawSaveData: bytes,
      },
      select: { id: true, filename: true, generation: true, trainerName: true, pokemonCount: true },
    });
    updateTag(TAGS.saves); updateTag(TAGS.save(created.id));
    return { success: true, data: created };
  } catch (e) {
    console.error("[uploadSave]", e);
    return { success: false, error: e instanceof Error ? e.message : "上传失败" };
  }
}

// ── 删除 ─────────────────────────────────────────────────
export async function deleteSaveAction(id: string): Promise<ActionState> {
  try {
    const userId = await requireUser();
    await assertOwned(userId, "save", id);
    await deleteSaveFile(userId, id);
    updateTag(TAGS.saves); updateTag(TAGS.save(id));
    return { success: true, data: undefined };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "删除失败" };
  }
}

// ── 箱操作（swap/sort——sidecar apply 字节编辑）─────────────
const swapSchema = z.object({ boxA: z.number().int().min(0).max(31), boxB: z.number().int().min(0).max(31) });
const sortBySchema = z.enum(["species", "level", "shiny", "name"]);

export async function swapBoxesAction(id: string, boxA: number, boxB: number): Promise<ActionState> {
  try {
    const userId = await requireUser();
    await assertOwned(userId, "save", id);
    const { boxA: a, boxB: b } = parse(swapSchema, { boxA, boxB });
    return applyEdit(userId, id, { type: "swap_boxes", box_a: a, box_b: b });
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "交换失败" };
  }
}

export async function sortBoxesAction(id: string, sortBy: string): Promise<ActionState> {
  try {
    const userId = await requireUser();
    await assertOwned(userId, "save", id);
    const s = parse(sortBySchema, sortBy);
    return applyEdit(userId, id, { type: "sort_boxes", sort_by: s });
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "排序失败" };
  }
}

export async function sortBoxAction(id: string, boxIndex: number, sortBy: string): Promise<ActionState> {
  try {
    const userId = await requireUser();
    await assertOwned(userId, "save", id);
    const s = parse(sortBySchema, sortBy);
    return applyEdit(userId, id, { type: "sort_box", box_index: boxIndex, sort_by: s });
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "排序失败" };
  }
}

// ── 备份 ─────────────────────────────────────────────────
export async function listBackupsAction(id: string): Promise<ActionState> {
  try {
    const userId = await requireUser();
    await assertOwned(userId, "save", id);
    const rows = await listBackups(id);
    return { success: true, data: rows };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "读取备份失败" };
  }
}

export async function createBackupAction(id: string): Promise<ActionState> {
  try {
    const userId = await requireUser();
    const row = await getSaveFileWithBytes(userId, id);
    if (!row) return { success: false, error: "存档不存在" };
    // 5 槽轮转：删除最旧（超 5 条）
    const backups = await listBackups(id);
    if (backups.length >= 5) {
      const keepIds = backups.slice(0, 4).map((b) => b.id);
      await prisma.saveBackup.deleteMany({ where: { saveFileId: id, id: { notIn: keepIds } } });
    }
    const created = await createBackup(id, new Uint8Array(row.rawSaveData), `备份 ${new Date().toLocaleString()}`);
    updateTag(TAGS.saves); updateTag(TAGS.save(id));
    return { success: true, data: created };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "创建备份失败" };
  }
}

export async function restoreBackupAction(id: string, backupId: string): Promise<ActionState> {
  try {
    const userId = await requireUser();
    await assertOwned(userId, "save", id);
    const backup = await getBackupBytes(backupId);
    if (!backup || backup.saveFileId !== id) return { success: false, error: "备份不存在" };
    const ok = await updateSaveBytes(userId, id, new Uint8Array(backup.rawSaveData));
    if (!ok) return { success: false, error: "存档不存在" };
    updateTag(TAGS.saves); updateTag(TAGS.save(id));
    return { success: true, data: undefined };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "恢复失败" };
  }
}

// ── 内部：apply 编辑（取字节 → sidecar 改 → 回写）──────────
async function applyEdit(userId: string, id: string, edit: SaveEdit): Promise<ActionState> {
  const row = await getSaveFileWithBytes(userId, id);
  if (!row) return { success: false, error: "存档不存在" };
  const res = await applySave(Buffer.from(row.rawSaveData).toString("base64"), row.filename, edit);
  if (!res.data_b64) return { success: false, error: "编辑未返回结果" };
  const newBytes = Buffer.from(res.data_b64, "base64");
  await updateSaveBytes(userId, id, new Uint8Array(newBytes));
  updateTag(TAGS.saves); updateTag(TAGS.save(id));
  return { success: true, data: { size: newBytes.length, pokemonCount: res.dto?.pokemon_count } };
}
