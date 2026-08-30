// [P4] 游戏版本 → ROM gameId 映射（复用旧 constants/games.ts 的 GBA/NDS 映射）
export const GBA_VERSION_MAP: Record<number, string> = {
  1: "pkm_sapphire", 2: "pkm_ruby", 3: "pkm_emerald",
  4: "pkm_firered", 5: "pkm_leafgreen",
  56: "pkm_ruby", 57: "pkm_emerald", 58: "pkm_firered",
};

export const NDS_VERSION_MAP: Record<number, string> = {
  10: "pkm_diamond", 11: "pkm_pearl", 12: "pkm_platinum",
  7: "pkm_heartgold", 8: "pkm_soulsilver",
  20: "pkm_white", 21: "pkm_black", 22: "pkm_white2", 23: "pkm_black2",
  62: "pkm_diamond", 63: "pkm_platinum", 64: "pkm_heartgold",
  66: "pkm_black", 67: "pkm_black2",
};

export function resolveGameId(gameVersion: number | null | undefined): string | null {
  if (gameVersion == null) return null;
  return GBA_VERSION_MAP[gameVersion] ?? NDS_VERSION_MAP[gameVersion] ?? null;
}

export function isGbaVersion(gameVersion: number | null | undefined): boolean {
  if (gameVersion == null) return false;
  return gameVersion in GBA_VERSION_MAP;
}
