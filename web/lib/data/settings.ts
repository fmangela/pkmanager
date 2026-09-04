// [P4] 组合封装：用户设置数据访问层（key-value，按设备隔离 — 规范 B8）
import { prisma } from "@/lib/prisma";

// 按设备读全部设置（map 返回）
export async function getSettings(userId: string, deviceId: string) {
  const rows = await prisma.userSetting.findMany({
    where: { userId, deviceId },
    select: { key: true, value: true },
  });
  return Object.fromEntries(rows.map((r) => [r.key, r.value])) as Record<string, string>;
}

export async function getSetting(userId: string, deviceId: string, key: string) {
  const row = await prisma.userSetting.findUnique({
    where: { userId_deviceId_key: { userId, deviceId, key } },
    select: { value: true },
  });
  return row?.value ?? null;
}

// upsert 单键（设备隔离）
export async function setSetting(userId: string, deviceId: string, key: string, value: string) {
  await prisma.userSetting.upsert({
    where: { userId_deviceId_key: { userId, deviceId, key } },
    create: { userId, deviceId, key, value },
    update: { value },
    select: { key: true },
  });
}

// 删除单键
export async function deleteSetting(userId: string, deviceId: string, key: string) {
  await prisma.userSetting.deleteMany({ where: { userId, deviceId, key } });
}
