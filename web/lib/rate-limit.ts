// [P4] 内存滑动窗口速率限制（规范 B3：认证类 Action 必须接入）
// 单实例部署可用；多实例/无状态部署需换 Redis 实现（部署遗留项，见 auth-nextauth-plan.md §3.4）
import { headers } from "next/headers";

const buckets = new Map<string, number[]>();
const MAX_BUCKETS = 10_000;

export type RateLimitResult = { ok: true } | { ok: false; retryAfterSec: number };

export function rateLimit(key: string, limit: number, windowMs: number): RateLimitResult {
  const now = Date.now();
  const fresh = (buckets.get(key) ?? []).filter((t) => now - t < windowMs);
  if (fresh.length >= limit) {
    return { ok: false, retryAfterSec: Math.max(1, Math.ceil((windowMs - (now - fresh[0])) / 1000)) };
  }
  fresh.push(now);
  buckets.set(key, fresh);
  if (buckets.size > MAX_BUCKETS) buckets.clear();
  return { ok: true };
}

/** 客户端 IP（Next 16 headers() 为 async） */
export async function clientIp(): Promise<string> {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip")?.trim() || "unknown";
}
