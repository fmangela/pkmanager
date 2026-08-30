"use server";

import {
  createBackupAction as createBackupActionImpl,
  deleteSaveAction as deleteSaveActionImpl,
  getSaveDetail as getSaveDetailImpl,
  listBackupsAction as listBackupsActionImpl,
  listSaves as listSavesImpl,
  restoreBackupAction as restoreBackupActionImpl,
  sortBoxAction as sortBoxActionImpl,
  sortBoxesAction as sortBoxesActionImpl,
  swapBoxesAction as swapBoxesActionImpl,
  uploadSaveAction as uploadSaveActionImpl,
} from "@/lib/actions/saves";

export async function listSaves(...args: Parameters<typeof listSavesImpl>) {
  return listSavesImpl(...args);
}

export async function getSaveDetail(...args: Parameters<typeof getSaveDetailImpl>) {
  return getSaveDetailImpl(...args);
}

export async function uploadSaveAction(...args: Parameters<typeof uploadSaveActionImpl>) {
  return uploadSaveActionImpl(...args);
}

export async function deleteSaveAction(...args: Parameters<typeof deleteSaveActionImpl>) {
  return deleteSaveActionImpl(...args);
}

export async function swapBoxesAction(...args: Parameters<typeof swapBoxesActionImpl>) {
  return swapBoxesActionImpl(...args);
}

export async function sortBoxesAction(...args: Parameters<typeof sortBoxesActionImpl>) {
  return sortBoxesActionImpl(...args);
}

export async function sortBoxAction(...args: Parameters<typeof sortBoxActionImpl>) {
  return sortBoxActionImpl(...args);
}

export async function listBackupsAction(...args: Parameters<typeof listBackupsActionImpl>) {
  return listBackupsActionImpl(...args);
}

export async function createBackupAction(...args: Parameters<typeof createBackupActionImpl>) {
  return createBackupActionImpl(...args);
}

export async function restoreBackupAction(...args: Parameters<typeof restoreBackupActionImpl>) {
  return restoreBackupActionImpl(...args);
}
