// [P4] 用户数据访问层（认证模块；select 限定 — 规范 B8）
import { prisma } from "@/lib/prisma";

export async function getUserByUsername(username: string) {
  return prisma.user.findUnique({
    where: { username },
    select: { id: true, username: true, email: true, passwordHash: true, isActive: true, preferredLang: true },
  });
}

export async function getUserByEmail(email: string) {
  return prisma.user.findUnique({
    where: { email },
    select: { id: true, username: true, email: true, passwordHash: true, isActive: true, preferredLang: true },
  });
}

export async function getUserById(id: string) {
  return prisma.user.findUnique({
    where: { id },
    select: { id: true, username: true, email: true, avatarUrl: true, preferredLang: true, createdAt: true },
  });
}

export async function createUser(data: { username: string; email: string; passwordHash: string; preferredLang?: string }) {
  return prisma.user.create({
    data: {
      username: data.username,
      email: data.email,
      passwordHash: data.passwordHash,
      preferredLang: data.preferredLang ?? "zh-Hans",
    },
    select: { id: true, username: true },
  });
}

// ── RefreshToken（设备管理：devices 页数据源）─────────────
export async function createRefreshToken(data: {
  userId: string;
  deviceId: string;
  tokenHash: string;
  jti: string;
  expiresAt: Date;
  deviceLabel?: string | null;
  userAgent?: string | null;
}) {
  return prisma.refreshToken.create({ data, select: { id: true } });
}

export async function revokeRefreshToken(deviceId: string) {
  await prisma.refreshToken.updateMany({
    where: { deviceId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}
