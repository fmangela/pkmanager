"use server";

import {
  batchPokedexAction as batchPokedexActionImpl,
  getBagAction as getBagActionImpl,
  getGenToolsAction as getGenToolsActionImpl,
  getPokedexAction as getPokedexActionImpl,
  getTrainerAction as getTrainerActionImpl,
  saveBagAction as saveBagActionImpl,
  saveGenToolsAction as saveGenToolsActionImpl,
  savePokedexAction as savePokedexActionImpl,
  saveTrainerAction as saveTrainerActionImpl,
} from "@/lib/actions/editor";

export async function getTrainerAction(...args: Parameters<typeof getTrainerActionImpl>) {
  return getTrainerActionImpl(...args);
}

export async function getBagAction(...args: Parameters<typeof getBagActionImpl>) {
  return getBagActionImpl(...args);
}

export async function saveTrainerAction(...args: Parameters<typeof saveTrainerActionImpl>) {
  return saveTrainerActionImpl(...args);
}

export async function saveBagAction(...args: Parameters<typeof saveBagActionImpl>) {
  return saveBagActionImpl(...args);
}

export async function getPokedexAction(...args: Parameters<typeof getPokedexActionImpl>) {
  return getPokedexActionImpl(...args);
}

export async function savePokedexAction(...args: Parameters<typeof savePokedexActionImpl>) {
  return savePokedexActionImpl(...args);
}

export async function batchPokedexAction(...args: Parameters<typeof batchPokedexActionImpl>) {
  return batchPokedexActionImpl(...args);
}

export async function getGenToolsAction(...args: Parameters<typeof getGenToolsActionImpl>) {
  return getGenToolsActionImpl(...args);
}

export async function saveGenToolsAction(...args: Parameters<typeof saveGenToolsActionImpl>) {
  return saveGenToolsActionImpl(...args);
}
