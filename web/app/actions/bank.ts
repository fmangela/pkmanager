"use server";

import {
  deleteBankAction as deleteBankActionImpl,
  exportBankAction as exportBankActionImpl,
  extractFromSaveAction as extractFromSaveActionImpl,
  getBankDetail as getBankDetailImpl,
  listBank as listBankImpl,
  moveToSaveAction as moveToSaveActionImpl,
} from "@/lib/actions/bank";

export async function listBank(...args: Parameters<typeof listBankImpl>) {
  return listBankImpl(...args);
}

export async function getBankDetail(...args: Parameters<typeof getBankDetailImpl>) {
  return getBankDetailImpl(...args);
}

export async function extractFromSaveAction(...args: Parameters<typeof extractFromSaveActionImpl>) {
  return extractFromSaveActionImpl(...args);
}

export async function moveToSaveAction(...args: Parameters<typeof moveToSaveActionImpl>) {
  return moveToSaveActionImpl(...args);
}

export async function deleteBankAction(...args: Parameters<typeof deleteBankActionImpl>) {
  return deleteBankActionImpl(...args);
}

export async function exportBankAction(...args: Parameters<typeof exportBankActionImpl>) {
  return exportBankActionImpl(...args);
}
