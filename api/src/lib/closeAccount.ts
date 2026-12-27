import { and, eq, inArray, or, sql } from "drizzle-orm";
import { db, type Tx } from "../db/index.js";
import {
  autoQuoteRules,
  bookings,
  emailVerificationTokens,
  messages,
  passwordResetTokens,
  proAvailability,
  proBookingSettings,
  proCategories,
  proProfiles,
  pushTokens,
  quotes,
  savedPros,
  serviceRequests,
  sessions,
  userBlocks,
  users,
} from "../db/schema.js";

// Takes a user out of the live marketplace: pro profile paused, open jobs closed,
// pending quotes withdrawn, upcoming bookings cancelled, signed out everywhere.
// Shared by account deletion and admin suspension.
export async function leaveMarketplace(tx: Tx, userId: string): Promise<{ proId: string | null }> {
  const [pro] = await tx
    .update(proProfiles)
    .set({ status: "paused", updatedAt: sql`now()` })
    .where(eq(proProfiles.userId, userId))
    .returning({ id: proProfiles.id });
  await tx
    .update(serviceRequests)
    .set({ status: "closed", updatedAt: sql`now()` })
    .where(and(eq(serviceRequests.customerId, userId), inArray(serviceRequests.status, ["open", "matched"])));
  if (pro) {
    await tx
      .update(quotes)
      .set({ status: "withdrawn", updatedAt: sql`now()` })
      .where(and(eq(quotes.proId, pro.id), eq(quotes.status, "sent")));
  }
  await tx
    .update(bookings)
    .set({ status: "cancelled", updatedAt: sql`now()` })
    .where(
      and(
        pro ? or(eq(bookings.customerId, userId), eq(bookings.proId, pro.id)) : eq(bookings.customerId, userId),
        inArray(bookings.status, ["requested", "confirmed"]),
      ),
    );
  await tx.delete(sessions).where(eq(sessions.userId, userId));
  return { proId: pro?.id ?? null };
}

// Account deletion. The user row stays (other people's records reference it) but
// everything the person gave us is removed or blanked: identity, contact details,
// pro profile, job text, messages and bookings notes. What stays: star ratings and
// review text (never shown with a name), quote prices, wallet ledger rows, and
// safety reports with the text that was reported (fraud and abuse prevention).
// Uploaded files are deleted from R2 by the caller, after this commits.
export async function deleteAccountData(userId: string): Promise<void> {
  await db.transaction(async (tx) => {
    const { proId } = await leaveMarketplace(tx, userId);
    await tx
      .update(users)
      .set({
        deletedAt: new Date(),
        email: `deleted+${userId}@deleted.prosvault`,
        passwordHash: "deleted",
        displayName: "Deleted user",
        phone: "",
        timezone: null,
        referralCode: null,
        isPlatformAdmin: false,
      })
      .where(eq(users.id, userId));

    if (proId) {
      await tx
        .update(proProfiles)
        .set({
          businessName: "Deleted pro",
          bio: "",
          city: "",
          serviceAreas: [],
          baseLat: null,
          baseLng: null,
          serviceRadiusKm: null,
          payUpiVpa: null,
          payRail: null,
          payHandle: null,
          idProofKey: null,
          verification: "unverified",
          verifiedAt: null,
          photoKeys: [],
        })
        .where(eq(proProfiles.id, proId));
      await tx.update(quotes).set({ message: "" }).where(eq(quotes.proId, proId));
      await tx.delete(proCategories).where(eq(proCategories.proId, proId));
      await tx.delete(autoQuoteRules).where(eq(autoQuoteRules.proId, proId));
      await tx.delete(proBookingSettings).where(eq(proBookingSettings.proId, proId));
      await tx.delete(proAvailability).where(eq(proAvailability.proId, proId));
      await tx.delete(savedPros).where(eq(savedPros.proId, proId));
    }

    await tx
      .update(serviceRequests)
      .set({
        title: "Deleted job",
        description: "",
        area: null,
        lat: null,
        lng: null,
        photoKeys: [],
        contactName: "Deleted user",
        contactPhone: "",
      })
      .where(eq(serviceRequests.customerId, userId));
    await tx.update(bookings).set({ contactName: "Deleted user", contactPhone: "", note: "" }).where(eq(bookings.customerId, userId));
    await tx.update(messages).set({ body: "Message deleted" }).where(eq(messages.senderId, userId));

    await tx.delete(savedPros).where(eq(savedPros.userId, userId));
    await tx.delete(pushTokens).where(eq(pushTokens.userId, userId));
    await tx.delete(passwordResetTokens).where(eq(passwordResetTokens.userId, userId));
    await tx.delete(emailVerificationTokens).where(eq(emailVerificationTokens.userId, userId));
    await tx.delete(userBlocks).where(or(eq(userBlocks.blockerId, userId), eq(userBlocks.blockedId, userId)));
  });
}
