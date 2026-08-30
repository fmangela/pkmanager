"use server";

import {
  loginAction as loginActionImpl,
  logoutAction as logoutActionImpl,
  registerAction as registerActionImpl,
} from "@/lib/actions/auth";
import type { AuthState } from "@/lib/actions/auth";

export async function registerAction(...args: Parameters<typeof registerActionImpl>): Promise<AuthState> {
  return registerActionImpl(...args);
}

export async function loginAction(...args: Parameters<typeof loginActionImpl>): Promise<AuthState> {
  return loginActionImpl(...args);
}

export async function logoutAction(...args: Parameters<typeof logoutActionImpl>) {
  return logoutActionImpl(...args);
}
