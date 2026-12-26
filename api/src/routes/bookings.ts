import { and, desc, eq, sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { requireAuth } from "../auth/plugin.js";
import { db } from "../db/index.js";
import { bookings, categories, proAvailability, proBookingSettings, proCategories, proProfiles, users } from "../db/schema.js";
import { validateSlot, type Window } from "../lib/booking.js";
import { conflict, invalid, notFound } from "../lib/errors.js";
import { notifyBookingDecision, notifyNewBooking } from "../lib/notify.js";
import { buildPayment, payoutOf } from "../lib/paymentRail.js";
import { proByUser } from "../lib/pros.js";
import { formatMinor, regionFor, userTimezone } from "../lib/region.js";

const UUID = z.string().uuid();

// Human slot label in the pro's timezone, e.g. "Mon, 5 Jan 2026, 10:00 AM".
function formatSlot(at: Date, tz: string, country: string): string {
  return new Intl.DateTimeFormat(regionFor(country).locale, {
    timeZone: tz,
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(at);
}

type BookingRow = typeof bookings.$inferSelect;

function baseView(b: BookingRow) {
  return {
    id: b.id,
    proId: b.proId,
    categoryId: b.categoryId,
    country: b.country,
    startAt: b.startAt.toISOString(),
    endAt: b.endAt.toISOString(),
    status: b.status,
    priceMinor: b.priceMinor,
    note: b.note,
    createdAt: b.createdAt.toISOString(),
  };
}

export async function bookingRoutes(fastify: FastifyInstance) {
  const app = fastify.withTypeProvider<ZodTypeProvider>();

  // B3: a customer books a slot with a pro. No-custody: payment happens directly
  // between them (surfaced on confirmation); ProsVault only coordinates the slot.
  app.post(
    "/pros/:id/book",
    {
      preHandler: requireAuth,
      schema: {
        params: z.object({ id: UUID }),
        body: z.object({
          categoryId: UUID,
          startAt: z.string().datetime(),
          note: z.string().trim().max(1000).optional(),
          contactName: z.string().trim().min(1).max(120),
          contactPhone: z.string().trim().min(7).max(20),
        }),
      },
    },
    async (req, reply) => {
      const b = req.body;
      const [row] = await db
        .select({ pro: proProfiles, tz: users.timezone, proUserCountry: users.country })
        .from(proProfiles)
        .innerJoin(users, eq(users.id, proProfiles.userId))
        .where(eq(proProfiles.id, req.params.id))
        .limit(1);
      if (!row || row.pro.status !== "active") throw notFound("pro");
      if (row.pro.userId === req.userId) throw invalid("cannot_book_self");

      const [me] = await db.select({ country: users.country }).from(users).where(eq(users.id, req.userId!)).limit(1);
      if (!me) throw notFound("account");
      if (row.pro.country !== me.country) throw invalid("pro_other_country");

      const [settings] = await db.select().from(proBookingSettings).where(eq(proBookingSettings.proId, row.pro.id)).limit(1);
      if (!settings || !settings.enabled) throw conflict("booking_disabled");

      const [offers] = await db
        .select({ categoryId: proCategories.categoryId })
        .from(proCategories)
        .where(and(eq(proCategories.proId, row.pro.id), eq(proCategories.categoryId, b.categoryId)))
        .limit(1);
      if (!offers) throw invalid("category_not_offered");

      const windows: Window[] = await db
        .select({ weekday: proAvailability.weekday, startMinute: proAvailability.startMinute, endMinute: proAvailability.endMinute })
        .from(proAvailability)
        .where(eq(proAvailability.proId, row.pro.id));

      const tz = userTimezone({ country: row.proUserCountry, timezone: row.tz });
      const start = new Date(b.startAt);
      const rules = { slotMinutes: settings.slotMinutes, leadTimeHours: settings.leadTimeHours, horizonDays: settings.horizonDays };
      const reason = validateSlot(start, rules, windows, tz, new Date());
      if (reason) throw invalid(reason);
      const end = new Date(start.getTime() + settings.slotMinutes * 60_000);

      const booking = await db.transaction(async (tx) => {
        // Overlap guard: reject if any live booking intersects [start, end).
        const [clash] = await tx
          .select({ id: bookings.id })
          .from(bookings)
          .where(
            and(
              eq(bookings.proId, row.pro.id),
              sql`${bookings.status} in ('requested','confirmed')`,
              sql`${bookings.startAt} < ${end.toISOString()}`,
              sql`${bookings.endAt} > ${start.toISOString()}`,
            ),
          )
          .limit(1);
        if (clash) return null;
        const [inserted] = await tx
          .insert(bookings)
          .values({
            proId: row.pro.id,
            customerId: req.userId!,
            categoryId: b.categoryId,
            country: row.pro.country,
            startAt: start,
            endAt: end,
            priceMinor: settings.priceMinor,
            note: b.note ?? "",
            contactName: b.contactName,
            contactPhone: b.contactPhone,
          })
          .onConflictDoNothing() // unique active (proId,startAt) backstop
          .returning();
        return inserted ?? null;
      });
      if (!booking) throw conflict("slot_taken");

      const [cat] = await db.select({ name: categories.name }).from(categories).where(eq(categories.id, b.categoryId)).limit(1);
      notifyNewBooking(
        {
          bookingId: booking.id,
          proId: row.pro.id,
          customerId: req.userId!,
          categoryName: cat?.name ?? "A service",
          whenText: formatSlot(start, tz, row.pro.country),
          priceText: booking.priceMinor != null ? formatMinor(booking.priceMinor, row.pro.country) : null,
        },
        (m) => req.log.info({ bookingId: booking.id }, m),
      );

      return reply.code(201).send({ booking: baseView(booking) });
    },
  );

  // B3: the caller-pro's incoming bookings (with customer contact + name).
  app.get("/bookings/incoming", { preHandler: requireAuth }, async (req) => {
    const pro = await proByUser(req.userId!);
    if (!pro) throw notFound("pro_profile");
    const rows = await db
      .select({ b: bookings, categoryName: categories.name, customerName: users.displayName })
      .from(bookings)
      .innerJoin(categories, eq(categories.id, bookings.categoryId))
      .innerJoin(users, eq(users.id, bookings.customerId))
      .where(eq(bookings.proId, pro.id))
      .orderBy(desc(bookings.startAt))
      .limit(200);
    return {
      bookings: rows.map((x) => ({
        ...baseView(x.b),
        categoryName: x.categoryName,
        customerName: x.customerName,
        // The booking customer's contact is revealed to the pro (they initiated it).
        contact: { name: x.b.contactName, phone: x.b.contactPhone },
      })),
    };
  });

  // B3: the caller-customer's bookings. A confirmed one carries the pro's own
  // no-custody payout (how to pay them directly) + a ready payment instruction.
  app.get("/bookings/mine", { preHandler: requireAuth }, async (req) => {
    const rows = await db
      .select({
        b: bookings,
        categoryName: categories.name,
        businessName: proProfiles.businessName,
        upiVpa: proProfiles.payUpiVpa,
        payRail: proProfiles.payRail,
        payHandle: proProfiles.payHandle,
      })
      .from(bookings)
      .innerJoin(categories, eq(categories.id, bookings.categoryId))
      .innerJoin(proProfiles, eq(proProfiles.id, bookings.proId))
      .where(eq(bookings.customerId, req.userId!))
      .orderBy(desc(bookings.startAt))
      .limit(200);
    return {
      bookings: rows.map((x) => {
        const payout = payoutOf({ upiVpa: x.upiVpa, payRail: x.payRail, payHandle: x.payHandle }, x.b.country as "IN" | "US");
        const showPay = x.b.status === "confirmed" && payout;
        const payment =
          showPay && x.b.priceMinor != null
            ? buildPayment({ rail: payout.rail, handle: payout.handle, payeeName: x.businessName, amountMinor: x.b.priceMinor, refId: x.b.id, purpose: "job payment" })
            : null;
        return {
          ...baseView(x.b),
          categoryName: x.categoryName,
          businessName: x.businessName,
          payout: showPay ? payout : null,
          payment,
        };
      }),
    };
  });

  // Pro decisions on a booking (confirm / decline / complete).
  for (const action of ["confirm", "decline", "complete"] as const) {
    app.post(`/bookings/:id/${action}`, { preHandler: requireAuth, schema: { params: z.object({ id: UUID }) } }, async (req) => {
      const pro = await proByUser(req.userId!);
      if (!pro) throw notFound("pro_profile");
      const from = action === "complete" ? "confirmed" : "requested";
      const to = action === "confirm" ? "confirmed" : action === "decline" ? "declined" : "completed";
      const [b] = await db
        .update(bookings)
        .set({ status: to, updatedAt: sql`now()` })
        .where(and(eq(bookings.id, req.params.id), eq(bookings.proId, pro.id), eq(bookings.status, from)))
        .returning();
      if (!b) throw conflict("booking_not_actionable");
      if (action === "confirm" || action === "decline") {
        const [u] = await db.select({ country: users.country, timezone: users.timezone }).from(users).where(eq(users.id, pro.userId)).limit(1);
        const tz = userTimezone({ country: u?.country, timezone: u?.timezone });
        notifyBookingDecision(
          { bookingId: b.id, proId: pro.id, customerId: b.customerId, status: to as "confirmed" | "declined", whenText: formatSlot(b.startAt, tz, b.country) },
          (m) => req.log.info({ bookingId: b.id }, m),
        );
      }
      return { booking: baseView(b) };
    });
  }

  // Cancel: either party, while the booking is still requested or confirmed.
  app.post("/bookings/:id/cancel", { preHandler: requireAuth, schema: { params: z.object({ id: UUID }) } }, async (req) => {
    const [existing] = await db
      .select({ b: bookings, proUserId: proProfiles.userId })
      .from(bookings)
      .innerJoin(proProfiles, eq(proProfiles.id, bookings.proId))
      .where(eq(bookings.id, req.params.id))
      .limit(1);
    if (!existing || (existing.b.customerId !== req.userId && existing.proUserId !== req.userId)) throw notFound("booking");
    const [b] = await db
      .update(bookings)
      .set({ status: "cancelled", updatedAt: sql`now()` })
      .where(and(eq(bookings.id, req.params.id), sql`${bookings.status} in ('requested','confirmed')`))
      .returning();
    if (!b) throw conflict("booking_not_actionable");
    // If the PRO cancelled, tell the customer.
    if (existing.proUserId === req.userId) {
      const [u] = await db.select({ country: users.country, timezone: users.timezone }).from(users).where(eq(users.id, existing.proUserId)).limit(1);
      const tz = userTimezone({ country: u?.country, timezone: u?.timezone });
      notifyBookingDecision(
        { bookingId: b.id, proId: b.proId, customerId: b.customerId, status: "cancelled", whenText: formatSlot(b.startAt, tz, b.country) },
        (m) => req.log.info({ bookingId: b.id }, m),
      );
    }
    return { booking: baseView(b) };
  });
}
