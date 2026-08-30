// [P2] 规范 B6：缓存 tag 常量集中管理，命名 `模块:实体`；fetch/查询与 revalidateTag 必须引用同一常量
export const TAGS = {
  saves: "saves",
  save: (id: string) => `save:${id}`,
  bank: "bank",
  bankItem: (id: string) => `bank:${id}`,
  resources: "resources",
  wonderCards: "wonder-cards",
  settings: (userId: string, deviceId: string) => `settings:${userId}:${deviceId}`,
} as const;
