import { and, eq, gt, lt, sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { requireAuth } from "../auth/plugin.js";
import { db } from "../db/index.js";
import { bookings, proAvailability, proBookingSettings, proProfiles, users } from "../db/schema.js";
import { generateOpenSlots, type Window } from "../lib/booking.js";
import { invalid, notFound } from "../lib/errors.js";
import { proByUser } from "../lib/pros.js";
import { userTimezone } from "../lib/region.js";

const UUID = z.string().uuid();

const windowSchema = z.object({
  weekday: z.number().int().min(0).max(6),
  startMinute: z.number().int().min(0).max(1440),
  endMinute: z.number().int().min(0).max(1440),
});

function settingsView(s: typeof proBookingSettings.$inferSelect) {
  return {
    enabled: s.enabled,
    slotMinutes: s.slotMinutes,
    priceMinor: s.priceMinor,
    leadTimeHours: s.leadTimeHours,
    horizonDays: s.horizonDays,
    note: s.note,
  };
}

export async function availabilityRoutes(fastify: FastifyInstance) {
  const app = fastify.withTypeProvider<ZodTypeProvider>();

  // B3: the caller-pro's own booking settings + weekly windows.
  app.get("/pros/me/availability", { preHandler: requireAuth }, async (req) => {
    const pro = await proByUser(req.userId!);
    if (!pro) throw notFound("pro_profile");
    const [settings] = await db.select().from(proBookingSettings).where(eq(proBookingSettings.proId, pro.id)).limit(1);
    const windows = await db
      .select({ weekday: proAvailability.weekday, startMinute: proAvailability.startMinute, endMinute: proAvailability.endMinute })
      .from(proAvailability)
      .where(eq(proAvailability.proId, pro.id));
    return { settings: settings ? settingsView(settings) : null, windows };
  });

  // B3: upsert booking settings + replace the weekly windows (all-or-nothing).
  app.put(
    "/pros/me/availability",
    {
      preHandler: requireAuth,
      schema: {
        body: z.object({
          enabled: z.boolean().default(false),
          slotMinutes: z.number().int().min(15).max(480).default(60),
          priceMinor: z.number().int().min(0).max(1_000_000_000).nullable().optional(),
          leadTimeHours: z.number().int().min(0).max(720).default(2),
          horizonDays: z.number().int().min(1).max(90).default(14),
          note: z.string().trim().max(1000).optional(),
          windows: z.array(windowSchema).max(50).default([]),
        }),
      },
    },
    async (req) => {
      const pro = await proByUser(req.userId!);
      if (!pro) throw notFound("pro_profile");
      const b = req.body;
      for (const w of b.windows) if (w.endMinute <= w.startMinute) throw invalid("window_end_before_start");

      await db.transaction(async (tx) => {
        await tx
          .insert(proBookingSettings)
          .values({
            proId: pro.id,
            enabled: b.enabled,
            slotMinutes: b.slotMinutes,
            priceMinor: b.priceMinor ?? null,
            leadTimeHours: b.leadTimeHours,
            horizonDays: b.horizonDays,
            note: b.note ?? "",
            updatedAt: sql`now()` as unknown as Date,
          })
          .onConflictDoUpdate({
            target: proBookingSettings.proId,
            set: {
              enabled: b.enabled,
              slotMinutes: b.slotMinutes,
              priceMinor: b.priceMinor ?? null,
              leadTimeHours: b.leadTimeHours,
              horizonDays: b.horizonDays,
              note: b.note ?? "",
              updatedAt: sql`now()` as unknown as Date,
            },
          });
        await tx.delete(proAvailability).where(eq(proAvailability.proId, pro.id));
        if (b.windows.length) {
          await tx.insert(proAvailability).values(b.windows.map((w) => ({ proId: pro.id, weekday: w.weekday, startMinute: w.startMinute, endMinute: w.endMinute })));
        }
      });

      const [settings] = await db.select().from(proBookingSettings).where(eq(proBookingSettings.proId, pro.id)).limit(1);
      return { settings: settings ? settingsView(settings) : null, windows: b.windows };
    },
  );

  // B3 (public): a pro's bookable slots. Returns enabled=false when not bookable.
  app.get("/pros/:id/availability", { schema: { params: z.object({ id: UUID }) } }, async (req) => {
    const [row] = await db
      .select({ pro: proProfiles, tz: users.timezone, userCountry: users.country })
      .from(proProfiles)
      .innerJoin(users, eq(users.id, proProfiles.userId))
      .where(eq(proProfiles.id, req.params.id))
      .limit(1);
    if (!row || row.pro.status !== "active") return { enabled: false as const };
    const [settings] = await db.select().from(proBookingSettings).where(eq(proBookingSettings.proId, row.pro.id)).limit(1);
    if (!settings || !settings.enabled) return { enabled: false as const };

    const windows: Window[] = await db
      .select({ weekday: proAvailability.weekday, startMinute: proAvailability.startMinute, endMinute: proAvailability.endMinute })
      .from(proAvailability)
      .where(eq(proAvailability.proId, row.pro.id));

    const now = new Date();
    const horizonEnd = new Date(now.getTime() + settings.horizonDays * 86_400_000);
    const busyRows = await db
      .select({ start: bookings.startAt, end: bookings.endAt })
      .from(bookings)
      .where(and(eq(bookings.proId, row.pro.id), sql`${bookings.status} in ('requested','confirmed')`, gt(bookings.endAt, now), lt(bookings.startAt, horizonEnd)));

    const tz = userTimezone({ country: row.userCountry, timezone: row.tz });
    const slots = generateOpenSlots(
      { slotMinutes: settings.slotMinutes, leadTimeHours: settings.leadTimeHours, horizonDays: settings.horizonDays },
      windows,
      busyRows,
      tz,
      now,
    );
    return {
      enabled: true as const,
      tz,
      slotMinutes: settings.slotMinutes,
      priceMinor: settings.priceMinor,
      note: settings.note,
      country: row.pro.country,
      slots,
    };
  });
}
