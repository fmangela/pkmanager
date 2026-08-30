// [P2] 精灵图 URL resolver（复用旧 client/src/lib/spriteUrl.ts 模式）
// 本地优先（web/public/assets/sprites/pokemon/），远端 CDN 兜底
const LOCAL_BASE = "/assets/sprites/pokemon/";
const CDN_BASE = "https://gcore.jsdelivr.net/gh/PokeAPI/sprites@master/sprites/pokemon/";

export function getPokemonSpriteUrl(speciesId: number): string {
  return `${LOCAL_BASE}${speciesId}.png`;
}

export function getHomeSpriteUrl(speciesId: number): string {
  return `${CDN_BASE}other/home/${speciesId}.png`;
}

export type SpriteStyle = "game" | "home";

export function getSpriteUrl(speciesId: number, style: SpriteStyle = "game"): string {
  return style === "home" ? getHomeSpriteUrl(speciesId) : getPokemonSpriteUrl(speciesId);
}
