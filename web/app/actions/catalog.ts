"use server";

import { z } from "zod";
import { requireUser } from "@/lib/actions/guard";
import { listCatalog, type CatalogKind } from "@/lib/data/catalog";

const kindSchema = z.enum(["species", "moves", "abilities", "natures", "items"]);

export async function getCatalogAction(kind: CatalogKind, lang?: string): Promise<{ id: number; name: string }[]> {
  const userId = await requireUser();
  void userId;
  const k = kindSchema.parse(kind);
  return listCatalog(k, lang ?? "zh-Hans");
}
