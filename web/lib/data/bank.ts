// [P4] 组合封装：银行（bank_pokemon）数据访问层（Prisma，select 限定 — 规范 B8）
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

// 列表（分页 + 简单筛选；pokemon_json 为 Json 字段透传）
export async function listBankPokemon(userId: string, opts: { species?: number; generation?: number; shinyOnly?: boolean; offset?: number; limit?: number } = {}) {
  const where = {
    userId,
    ...(opts.species ? { species: opts.species } : {}),
    ...(opts.generation ? { generation: opts.generation } : {}),
    ...(opts.shinyOnly ? { isShiny: true } : {}),
  };
  const [rows, total] = await prisma.$transaction([
    prisma.bankPokemon.findMany({
      where,
      select: {
        id: true, species: true, speciesName: true, nickname: true, level: true,
        natureName: true, abilityName: true, generation: true, isShiny: true,
        isEgg: true, isValid: true, pokemonJson: true, updatedAt: true,
      },
      orderBy: { sortOrder: "asc" },
      skip: opts.offset ?? 0,
      take: Math.min(opts.limit ?? 50, 200),
    }),
    prisma.bankPokemon.count({ where }),
  ]);
  return { rows, total };
}

// 单条（含二进制，供 sidecar 编辑）
export async function getBankPokemon(userId: string, id: string) {
  const row = await prisma.bankPokemon.findFirst({
    where: { id, userId },
    select: { id: true, pkmDataBase64: true, pokemonJson: true, species: true, speciesName: true, generation: true },
  });
  return row;
}

// 新增（PKM 从存档提取后入库）
export async function createBankPokemon(data: {
  userId: string; species: number; speciesName: string; nickname?: string | null;
  level: number; nature?: number | null; natureName?: string | null;
  ability?: number | null; abilityName?: string | null;
  generation: number; gameVersion?: number | null; isShiny: boolean; isEgg: boolean;
  pokemonJson: Prisma.InputJsonValue; pkmDataBase64?: string | null; source?: string | null; sourceSaveId?: string | null;
}) {
  return prisma.bankPokemon.create({
    data,
    select: { id: true },
  });
}

// 批量删除
export async function deleteBankPokemon(userId: string, ids: string[], tx: Prisma.TransactionClient = prisma) {
  if (ids.length === 0) return 0;
  const r = await tx.bankPokemon.deleteMany({ where: { id: { in: ids }, userId } });
  return r.count;
}

// 批量取 PKM（导出 zip 用）
export async function getBankPkmByIds(userId: string, ids: string[]) {
  if (ids.length === 0) return [];
  return prisma.bankPokemon.findMany({
    where: { id: { in: ids }, userId },
    select: { id: true, speciesName: true, nickname: true, pkmDataBase64: true },
  });
}
