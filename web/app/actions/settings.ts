"use server";

import {
  deleteSettingAction as deleteSettingActionImpl,
  getSettingAction as getSettingActionImpl,
  getSettingsAction as getSettingsActionImpl,
  setSettingAction as setSettingActionImpl,
} from "@/lib/actions/settings";

export async function getSettingsAction(...args: Parameters<typeof getSettingsActionImpl>) {
  return getSettingsActionImpl(...args);
}

export async function getSettingAction(...args: Parameters<typeof getSettingActionImpl>) {
  return getSettingActionImpl(...args);
}

export async function setSettingAction(...args: Parameters<typeof setSettingActionImpl>) {
  return setSettingActionImpl(...args);
}

export async function deleteSettingAction(...args: Parameters<typeof deleteSettingActionImpl>) {
  return deleteSettingActionImpl(...args);
}
