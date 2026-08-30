"use server";

import { syncSaveAction as syncSaveActionImpl } from "@/lib/actions/emulator";

export async function syncSaveAction(...args: Parameters<typeof syncSaveActionImpl>) {
  return syncSaveActionImpl(...args);
}
