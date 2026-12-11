"use client";

// Account deletion lives in its own module so the shared typed client in
// lib/api.ts stays untouched (merge-safety). The delete-account page imports
// deleteAccount() from here.
import { request } from "./api";

/** Soft-deletes the signed-in account. POST /me/delete → 204. */
export function deleteAccount(): Promise<void> {
  return request<void>("/me/delete", { method: "POST" });
}
