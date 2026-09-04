// [P4] 组合封装：静态资源名称查表（res_* 只读数据，Prisma — 规范 B8）
import { prisma } from "@/lib/prisma";

const LANGS = ["zh-Hans", "zh-Hant", "en", "ja", "fr", "it", "de", "es", "es-419", "ko"] as const;
type Lang = (typeof LANGS)[number];

function normalizeLang(lang?: string | null): Lang {
  if (lang && (LANGS as readonly string[]).includes(lang)) return lang as Lang;
  return "zh-Hans";
}

export async function getSpeciesName(speciesId: number, lang?: string | null) {
  const row = await prisma.resourceSpecies.findUnique({
    where: { id_lang: { id: speciesId, lang: normalizeLang(lang) } },
    select: { name: true },
  });
  return row?.name ?? null;
}

export async function listSpeciesNames(lang?: string | null) {
  const rows = await prisma.resourceSpecies.findMany({
    where: { lang: normalizeLang(lang) },
    select: { id: true, name: true },
  });
  return rows;
}

export async function listMoveNames(lang?: string | null) {
  const rows = await prisma.resourceMove.findMany({
    where: { lang: normalizeLang(lang) },
    select: { id: true, name: true },
  });
  return rows;
}

export async function listAbilityNames(lang?: string | null) {
  const rows = await prisma.resourceAbility.findMany({
    where: { lang: normalizeLang(lang) },
    select: { id: true, name: true },
  });
  return rows;
}

export async function listNatureNames(lang?: string | null) {
  const rows = await prisma.resourceNature.findMany({
    where: { lang: normalizeLang(lang) },
    select: { id: true, name: true },
  });
  return rows;
}

export async function listItemNames(lang?: string | null) {
  const rows = await prisma.resourceItem.findMany({
    where: { lang: normalizeLang(lang) },
    select: { id: true, name: true },
  });
  return rows;
}
