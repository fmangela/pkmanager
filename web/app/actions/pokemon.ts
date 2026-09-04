"use server";

import {
  autoFixPkmAction as autoFixPkmActionImpl,
  evolutionsAction as evolutionsActionImpl,
  evolvePkmAction as evolvePkmActionImpl,
  exportShowdownAction as exportShowdownActionImpl,
  importShowdownAction as importShowdownActionImpl,
  validatePkmAction as validatePkmActionImpl,
  savePkmEditsAction as savePkmEditsActionImpl,
  encounterSearchAction as encounterSearchActionImpl,
  applyEncounterAction as applyEncounterActionImpl,
} from "@/lib/actions/pokemon";

export async function validatePkmAction(...args: Parameters<typeof validatePkmActionImpl>) {
  return validatePkmActionImpl(...args);
}

export async function evolutionsAction(...args: Parameters<typeof evolutionsActionImpl>) {
  return evolutionsActionImpl(...args);
}

export async function exportShowdownAction(...args: Parameters<typeof exportShowdownActionImpl>) {
  return exportShowdownActionImpl(...args);
}

export async function evolvePkmAction(...args: Parameters<typeof evolvePkmActionImpl>) {
  return evolvePkmActionImpl(...args);
}

export async function autoFixPkmAction(...args: Parameters<typeof autoFixPkmActionImpl>) {
  return autoFixPkmActionImpl(...args);
}

export async function importShowdownAction(...args: Parameters<typeof importShowdownActionImpl>) {
  return importShowdownActionImpl(...args);
}

export async function savePkmEditsAction(...args: Parameters<typeof savePkmEditsActionImpl>) {
  return savePkmEditsActionImpl(...args);
}

export async function encounterSearchAction(...args: Parameters<typeof encounterSearchActionImpl>) {
  return encounterSearchActionImpl(...args);
}

export async function applyEncounterAction(...args: Parameters<typeof applyEncounterActionImpl>) {
  return applyEncounterActionImpl(...args);
}
