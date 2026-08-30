// [P4] 用户设置 Server Actions（按设备隔离 key-value；B2 + B3）
"use server";

import { z } from "zod";
import { updateTag } from "next/cache";
import type { ActionResult } from "@/app/actions/types";
import { requireUser, parse, sanitize } from "@/lib/actions/guard";
import { TAGS } from "@/lib/cache-tags";
import { getOrCreateDeviceId } from "@/lib/auth/session";
import { getSettings, getSetting, setSetting, deleteSetting } from "@/lib/data/settings";

export type ActionState<T = unknown> = ActionResult<T>;

// ── 读全部（Server Component 直接调用）────────────────────
export async function getSettingsAction(): Promise<Record<string, string>> {
  const userId = await requireUser();
  const deviceId = await getOrCreateDeviceId();
  return getSettings(userId, deviceId);
}

export async function getSettingAction(key: string): Promise<string | null> {
  const userId = await requireUser();
  const deviceId = await getOrCreateDeviceId();
  return getSetting(userId, deviceId, sanitize(key, 64));
}

// ── 写 ──────────────────────────────────────────────────
const setSchema = z.object({ key: z.string().min(1).max(64), value: z.string().max(4096) });

export async function setSettingAction(input: unknown): Promise<ActionState> {
  try {
    const userId = await requireUser();
    const deviceId = await getOrCreateDeviceId();
    const { key, value } = parse(setSchema, {
      key: sanitize((input as { key?: string })?.key ?? "", 64),
      value: sanitize((input as { value?: string })?.value ?? "", 4096),
    });
    await setSetting(userId, deviceId, key, value);
    updateTag(TAGS.settings(userId, deviceId));
    return { success: true, data: null };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "保存失败" };
  }
}

export async function deleteSettingAction(key: string): Promise<ActionState> {
  try {
    const userId = await requireUser();
    const deviceId = await getOrCreateDeviceId();
    await deleteSetting(userId, deviceId, sanitize(key, 64));
    updateTag(TAGS.settings(userId, deviceId));
    return { success: true, data: null };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "删除失败" };
  }
}
