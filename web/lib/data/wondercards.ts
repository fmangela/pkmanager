// [P4] 组合封装：配信 Wonder Card 数据访问层（Prisma，select 限定 — 规范 B8）
import { prisma } from "@/lib/prisma";

export type WcListParams = {
  gameVersion?: string;
  language?: string;
  speciesId?: number;
  offset?: number;
  limit?: number;
};

// 列表（不含二进制，select 限定 + 分页）
export async function listWonderCards(params: WcListParams = {}) {
  const where = {
    ...(params.gameVersion ? { gameVersion: params.gameVersion } : {}),
    ...(params.language ? { language: params.language } : {}),
    ...(params.speciesId ? { speciesId: params.speciesId } : {}),
  };
  const [rows, total] = await prisma.$transaction([
    prisma.wonderCard.findMany({
      where,
      select: {
        id: true, cardId: true, gameVersion: true, title: true, description: true,
        speciesId: true, itemId: true, language: true, cardType: true,
        releaseDate: true, createdAt: true,
      },
      orderBy: { createdAt: "desc" },
      skip: params.offset ?? 0,
      take: Math.min(params.limit ?? 50, 200),
    }),
    prisma.wonderCard.count({ where }),
  ]);
  return { rows, total };
}

// 单条（含 rawData 二进制，供 sidecar wc/inject）
export async function getWonderCardWithData(id: string) {
  const row = await prisma.wonderCard.findUnique({
    where: { id },
    select: {
      id: true, cardId: true, gameVersion: true, cardType: true,
      language: true, title: true, rawData: true,
    },
  });
  return row;
}

// 新增（sidecar wc/parse 成功后入库；唯一约束冲突时跳过）
export async function createWonderCard(data: {
  cardId: number; gameVersion: string; title: string; description?: string | null;
  speciesId?: number | null; itemId?: number | null; language: string;
  cardType: string; rawData: Uint8Array<ArrayBuffer>; releaseDate?: Date | null;
}) {
  try {
    const row = await prisma.wonderCard.create({ data, select: { id: true } });
    return { created: true as const, id: row.id };
  } catch (e) {
    if (e instanceof Error && e.message.includes("Unique constraint")) {
      return { created: false as const, id: null as string | null };
    }
    throw e;
  }
}

// 按 gameVersion 去重计数（配信库页统计）
export async function countWonderCardsByVersion() {
  const rows = await prisma.wonderCard.groupBy({
    by: ["gameVersion"],
    _count: { id: true },
  });
  return Object.fromEntries(rows.map((r) => [r.gameVersion, r._count.id]));
}
