"use server";

import {
  clearCardsAction as clearCardsActionImpl,
  injectCardAction as injectCardActionImpl,
  listAvailableCards as listAvailableCardsImpl,
  listInjectedCards as listInjectedCardsImpl,
  removeCardAction as removeCardActionImpl,
} from "@/lib/actions/wondercards";

export async function listAvailableCards(...args: Parameters<typeof listAvailableCardsImpl>) {
  return listAvailableCardsImpl(...args);
}

export async function listInjectedCards(...args: Parameters<typeof listInjectedCardsImpl>) {
  return listInjectedCardsImpl(...args);
}

export async function injectCardAction(...args: Parameters<typeof injectCardActionImpl>) {
  return injectCardActionImpl(...args);
}

export async function removeCardAction(...args: Parameters<typeof removeCardActionImpl>) {
  return removeCardActionImpl(...args);
}

export async function clearCardsAction(...args: Parameters<typeof clearCardsActionImpl>) {
  return clearCardsActionImpl(...args);
}
