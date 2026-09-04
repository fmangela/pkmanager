// [P4] 组合封装：存档元数据数据访问层（Prisma，select 限定返回字段 — 规范 B8）
// 注意：Server Actions（B2 鉴权）在 app/actions/ 层，本层只收 userId 参数
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

// 列表（不含二进制，select 限定）
export async function listSaveFiles(userId: string) {
  const rows = await prisma.saveFile.findMany({
    where: { userId },
    select: {
      id: true, filename: true, fileSize: true, generation: true, gameVersion: true,
      trainerName: true, trainerId: true, secretId: true, playTime: true,
      boxCount: true, pokemonCount: true, isModified: true, updatedAt: true, createdAt: true,
    },
    orderBy: { updatedAt: "desc" },
  });
  return rows.map((r) => ({ ...r, fileSize: Number(r.fileSize) }));
}

// 详情（含 raw 字节，供 sidecar 运算；ownership 校验 where 内）
export async function getSaveFileWithBytes(userId: string, id: string) {
  const row = await prisma.saveFile.findFirst({
    where: { id, userId },
    select: {
      id: true, userId: true, filename: true, fileSize: true, generation: true,
      gameVersion: true, rawSaveData: true, boxCount: true, pokemonCount: true,
    },
  });
  if (!row) return null;
  return { ...row, fileSize: Number(row.fileSize) };
}

// 更新存档字节 + 标记修改（sidecar apply 成功后回写）
export async function updateSaveBytes(
  userId: string,
  id: string,
  data: Uint8Array<ArrayBuffer>,
  tx: Prisma.TransactionClient = prisma,
) {
  const updated = await tx.saveFile.updateMany({
    where: { id, userId },
    data: { rawSaveData: data, isModified: true, fileSize: BigInt(data.byteLength), updatedAt: new Date() },
  });
  return updated.count > 0;
}

// 删除（级联删 box/bank 引用由 FK 处理）
export async function deleteSaveFile(userId: string, id: string) {
  const r = await prisma.saveFile.deleteMany({ where: { id, userId } });
  return r.count > 0;
}

// 备份：创建（5 槽轮转由 Action 层编排）
export async function createBackup(saveFileId: string, rawSaveData: Uint8Array<ArrayBuffer>, label?: string) {
  return prisma.saveBackup.create({
    data: { saveFileId, rawSaveData, label: label ?? null },
    select: { id: true, createdAt: true, label: true },
  });
}

export async function listBackups(saveFileId: string) {
  return prisma.saveBackup.findMany({
    where: { saveFileId },
    select: { id: true, label: true, createdAt: true },
    orderBy: { createdAt: "desc" },
    take: 5,
  });
}

export async function getBackupBytes(id: string) {
  const row = await prisma.saveBackup.findUnique({
    where: { id },
    select: { id: true, rawSaveData: true, saveFileId: true },
  });
  return row;
}

// 统计（仪表盘）
export async function countSaveFiles(userId: string) {
  return prisma.saveFile.count({ where: { userId } });
}
