// [P4] 组合封装：存档箱宝可梦数据访问层（Prisma，select 限定 — 规范 B8）
// ⚠ 死表兼容：save_box_pokemon 全仓库无写入（420 行历史遗留），新架构箱子实况数据
//   一律来自 sidecar parse（live bytes），本层仅保留读取接口供迁移期对照/清理用。
import { prisma } from "@/lib/prisma";

// 按存档读全部槽位（供迁移期对照；新 UI 用 sidecar parse 代替）
export async function listBoxSlotsBySave(saveFileId: string) {
  return prisma.saveBoxPokemon.findMany({
    where: { saveFileId },
    select: {
      boxIndex: true, slotIndex: true, isEmpty: true, species: true,
      speciesName: true, level: true, isShiny: true, isEgg: true, pokemonJson: true,
    },
    orderBy: [{ boxIndex: "asc" }, { slotIndex: "asc" }],
  });
}

// 统计非空格数（迁移验收对照指标）
export async function countBoxPokemon(saveFileId: string) {
  return prisma.saveBoxPokemon.count({ where: { saveFileId, isEmpty: false } });
}
