// [P4] 组合封装：编辑目录数据层（res_* 本地化表；物种/招式/特性/性格/道具）
import { prisma } from "@/lib/prisma";

export type CatalogKind = "species" | "moves" | "abilities" | "natures" | "items";

export interface CatalogEntry {
  id: number;
  name: string;
}

const LANGS = ["zh-Hans", "zh-Hant", "en", "ja", "fr", "it", "de", "es", "es-419", "ko"] as const;
const normalizeLang = (lang: string): string => (LANGS as readonly string[]).includes(lang) ? lang : "zh-Hans";

export async function listCatalog(kind: CatalogKind, lang = "zh-Hans"): Promise<CatalogEntry[]> {
  const l = normalizeLang(lang);
  switch (kind) {
    case "species":
      return (await prisma.resourceSpecies.findMany({ where: { lang: l }, select: { id: true, name: true }, orderBy: { id: "asc" } }))
        .map((r) => ({ id: r.id, name: r.name }));
    case "moves":
      return (await prisma.resourceMove.findMany({ where: { lang: l }, select: { id: true, name: true }, orderBy: { id: "asc" } }))
        .map((r) => ({ id: r.id, name: r.name }));
    case "abilities":
      return (await prisma.resourceAbility.findMany({ where: { lang: l }, select: { id: true, name: true }, orderBy: { id: "asc" } }))
        .map((r) => ({ id: r.id, name: r.name }));
    case "natures":
      return (await prisma.resourceNature.findMany({ where: { lang: l }, select: { id: true, name: true }, orderBy: { id: "asc" } }))
        .map((r) => ({ id: r.id, name: r.name }));
    case "items":
      return (await prisma.resourceItem.findMany({ where: { lang: l }, select: { id: true, name: true }, orderBy: { id: "asc" } }))
        .map((r) => ({ id: r.id, name: r.name }));
  }
}
