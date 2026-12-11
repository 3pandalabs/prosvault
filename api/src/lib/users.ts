import { users } from "../db/schema.js";

type UserRow = typeof users.$inferSelect;

/** `user` shape returned by auth + /me. Never includes the password hash. */
export function userView(u: UserRow) {
  return {
    id: u.id,
    email: u.email,
    emailVerified: u.emailVerifiedAt !== null,
    displayName: u.displayName,
    phone: u.phone,
    country: u.country,
    isPlatformAdmin: u.isPlatformAdmin,
    createdAt: u.createdAt.toISOString(),
  };
}
