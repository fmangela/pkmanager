// [P4] 设备 cookie 管理（多设备登记数据源；会话由 NextAuth JWT 接管，见 docs/auth-nextauth-plan.md §3.2）
// 原自研会话（HMAC-SHA256 cookie + createSession/getSessionUserId/clearSession）已被 NextAuth 取代并移除。
import { cookies } from "next/headers";

export const DEVICE_COOKIE = "pkmanager_device";

/** 设备 ID（多设备管理；首次访问生成并固化，365 天） */
export async function getOrCreateDeviceId(): Promise<string> {
  const store = await cookies();
  const existing = store.get(DEVICE_COOKIE)?.value;
  if (existing) return existing;
  const deviceId = crypto.randomUUID();
  store.set(DEVICE_COOKIE, deviceId, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 365 * 86400 });
  return deviceId;
}
