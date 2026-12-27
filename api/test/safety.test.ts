// Reports, blocks, suspension and account deletion, driven through the real routes
// against a real database. Needs Postgres, so it only runs when TEST_DATABASE_URL
// points at an EMPTY throwaway database (PGlite behind @electric-sql/pglite-socket works:
// `pglite-server -p 5499`). Without it the suite is skipped.
import { randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const url = process.env.TEST_DATABASE_URL;
// Unique per run, so browse and matching only ever see this run's pros.
const CITY = `Springfield ${randomUUID().slice(0, 8)}`;

describe.skipIf(!url)("safety", { timeout: 30_000 }, () => {
  let app: Awaited<ReturnType<typeof import("../src/app.js").buildApp>>;
  let dbm: typeof import("../src/db/index.js");
  let sign: typeof import("../src/auth/jwt.js").signAccessToken;
  let hash: typeof import("../src/auth/password.js").hashSecret;
  let categoryId: string;

  // Stand-in for R2: holds object keys, answers ListObjectsV2 and DeleteObjects.
  const stored = new Set<string>();
  let r2: Server;
  function fakeR2(): Promise<string> {
    r2 = createServer((req, res) => {
      const u = new URL(req.url!, "http://r2");
      let body = "";
      req.on("data", (d) => (body += d));
      req.on("end", () => {
        res.setHeader("content-type", "application/xml");
        if (req.method === "POST") {
          for (const m of body.matchAll(/<Key>([^<]+)<\/Key>/g)) stored.delete(m[1]);
          return res.end("<DeleteResult></DeleteResult>");
        }
        const keys = [...stored].filter((k) => k.startsWith(u.searchParams.get("prefix") ?? ""));
        res.end(`<ListBucketResult>${keys.map((k) => `<Contents><Key>${k}</Key></Contents>`).join("")}</ListBucketResult>`);
      });
    });
    return new Promise((ok) => r2.listen(0, "127.0.0.1", () => ok(`http://127.0.0.1:${(r2.address() as AddressInfo).port}`)));
  }

  type Actor = { id: string; email: string; proId: string };

  async function call(who: Actor | null, method: "GET" | "POST" | "DELETE", path: string, body?: unknown) {
    const res = await app.inject({
      method,
      url: path,
      headers: who ? { authorization: `Bearer ${sign({ sub: who.id })}` } : {},
      ...(body !== undefined ? { payload: body as object } : {}),
    });
    return { status: res.statusCode, body: res.body ? res.json() : null };
  }

  async function makeUser(name: string, opts: { pro?: boolean; admin?: boolean } = {}): Promise<Actor> {
    const { db, schema } = dbm;
    const email = `${name}-${randomUUID().slice(0, 8)}@example.com`;
    const [u] = await db
      .insert(schema.users)
      .values({ email, passwordHash: await hash("correct horse battery"), displayName: name, phone: "+15550100000", country: "US", emailVerifiedAt: new Date(), isPlatformAdmin: opts.admin ?? false })
      .returning();
    let proId = "";
    if (opts.pro) {
      const [p] = await db.insert(schema.proProfiles).values({ userId: u.id, country: "US", businessName: `${name} Co`, bio: "bio text", city: CITY }).returning();
      await db.insert(schema.proCategories).values({ proId: p.id, categoryId });
      proId = p.id;
    }
    return { id: u.id, email, proId };
  }

  const job = (extra: object = {}) => ({ categoryId, title: "Fix a tap", description: "It drips", city: CITY, contactName: "Sam", contactPhone: "+15550100000", ...extra });

  /** Customer posts to a pro, the pro unlocks, and a thread exists. */
  async function engaged() {
    const customer = await makeUser("customer");
    const pro = await makeUser("pro", { pro: true });
    const requestId = (await call(customer, "POST", "/requests", job({ targetProId: pro.proId }))).body.request.id as string;
    const lead = (await call(pro, "GET", "/leads/mine")).body.leads[0];
    expect((await call(pro, "POST", `/leads/${lead.id}/unlock`)).status).toBe(200);
    const conversationId = (await call(pro, "POST", `/requests/${requestId}/conversation`, {})).body.conversation.id as string;
    return { customer, pro, requestId, leadId: lead.id as string, conversationId };
  }

  beforeAll(async () => {
    Object.assign(process.env, {
      DATABASE_URL: url,
      JWT_SECRET: "test-secret-test-secret",
      R2_ACCOUNT_ID: "x",
      R2_ACCESS_KEY_ID: "x",
      R2_SECRET_ACCESS_KEY: "x",
      R2_ENDPOINT: await fakeR2(),
      PAYMENTS_ENABLED: "false",
      // Never mail from a test, whatever a developer's .env says.
      SMTP_USER: "",
      SMTP_PASS: "",
      MAILER_URL: "",
      MAILER_TOKEN: "",
    });
    dbm = await import("../src/db/index.js");
    // One connection: pglite-socket shares one session, and overlapping clients there can
    // swap each other's parameters (the notify code queries in the background).
    dbm.pool.options.max = 1;
    const { migrate } = await import("drizzle-orm/node-postgres/migrator");
    await migrate(dbm.db, { migrationsFolder: "./drizzle" });
    sign = (await import("../src/auth/jwt.js")).signAccessToken;
    hash = (await import("../src/auth/password.js")).hashSecret;
    app = await (await import("../src/app.js")).buildApp();
    const [c] = await dbm.db.insert(dbm.schema.categories).values({ slug: `plumbing-${randomUUID()}`, name: "Plumbing", groupKey: "home" }).returning();
    categoryId = c.id;
  }, 60_000);

  afterAll(async () => {
    await app?.close();
    await dbm?.pool.end();
    r2?.close();
  });

  it("migration 0011 can run twice", async () => {
    const { readFileSync, readdirSync } = await import("node:fs");
    const file = readdirSync("drizzle").find((f) => f.startsWith("0011"))!;
    for (const stmt of readFileSync(`drizzle/${file}`, "utf8").split("--> statement-breakpoint")) await dbm.pool.query(stmt);
  });

  it("takes reports on every target, once each, and only from people who can see it", async () => {
    const { customer, pro, requestId, conversationId } = await engaged();
    const outsider = await makeUser("outsider", { pro: true });
    const msg = (await call(pro, "POST", `/conversations/${conversationId}/messages`, { body: "rude words" })).body.message.id;
    const report = (who: Actor | null, targetType: string, targetId: string) => call(who, "POST", "/reports", { targetType, targetId, reason: "harassment" });

    expect((await report(null, "pro", pro.proId)).status).toBe(401);
    expect((await report(customer, "pro", pro.proId)).status).toBe(201);
    expect((await report(customer, "pro", pro.proId)).status).toBe(201); // repeat is a no-op
    expect((await report(customer, "message", msg)).status).toBe(201);
    expect((await report(pro, "message", msg)).status).toBe(400); // own message
    expect((await report(outsider, "message", msg)).status).toBe(404);
    expect((await report(pro, "request", requestId)).status).toBe(201);
    expect((await report(outsider, "request", requestId)).status).toBe(404);
    expect((await report(customer, "review", randomUUID())).status).toBe(404);
    expect((await report(customer, "booking", randomUUID())).status).toBe(404);

    const mine = await dbm.db.select().from(dbm.schema.reports);
    const forMsg = mine.filter((r) => r.targetId === msg);
    expect(forMsg).toHaveLength(1);
    expect(forMsg[0]).toMatchObject({ reportedUserId: pro.id, contentSnapshot: "rude words" });
    expect(mine.filter((r) => r.targetId === pro.proId)).toHaveLength(1);
  });

  it("a block stops chat, quotes, unlocks, direct contact, matching and booking both ways", async () => {
    const { customer, pro, requestId, conversationId } = await engaged();
    // A second, still-locked lead from the same customer.
    await call(customer, "POST", "/requests", job({ targetProId: pro.proId, title: "Second job" }));
    const locked = (await call(pro, "GET", "/leads/mine")).body.leads.find((l: { status: string }) => l.status === "available");

    // The pro takes bookings, any day, so only the block can refuse one below.
    await dbm.db.insert(dbm.schema.proBookingSettings).values({ proId: pro.proId, enabled: true });
    await dbm.db.insert(dbm.schema.proAvailability).values([0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ proId: pro.proId, weekday, startMinute: 540, endMinute: 1020 })));
    const startAt = (await call(null, "GET", `/pros/${pro.proId}/availability`)).body.slots[0] as string;
    const book = () => call(customer, "POST", `/pros/${pro.proId}/book`, { categoryId, startAt, contactName: "Sam", contactPhone: "+15550100000" });

    const blocked = await call(customer, "POST", "/blocks", { conversationId });
    expect(blocked.status).toBe(201);
    expect(blocked.body.block.label).toBe("pro Co");

    for (const who of [customer, pro]) {
      const r = await call(who, "POST", `/conversations/${conversationId}/messages`, { body: "hi" });
      expect(r).toMatchObject({ status: 409, body: { error: "user_unavailable" } });
    }
    const asCustomer = await call(customer, "GET", `/conversations/${conversationId}/messages`);
    expect(asCustomer.body).toMatchObject({ blocked: true, blockId: blocked.body.block.id });
    expect((await call(pro, "GET", `/conversations/${conversationId}/messages`)).body).toMatchObject({ blocked: true, blockId: null });

    expect((await call(pro, "POST", `/requests/${requestId}/quote`, { priceMinMinor: 100 })).status).toBe(409);
    expect((await call(pro, "POST", `/leads/${locked.id}/unlock`)).status).toBe(404);
    expect((await call(pro, "GET", "/leads/mine")).body.leads).toHaveLength(0);
    expect((await call(customer, "POST", "/requests", job({ targetProId: pro.proId }))).body.error).toBe("pro_unavailable");
    expect((await book()).body.error).toBe("booking_disabled");

    const fanOut = async () => {
      const id = (await call(customer, "POST", "/requests", job({ title: "Fan out" }))).body.request.id;
      const rows = await dbm.db.select().from(dbm.schema.leads);
      return rows.some((l) => l.requestId === id && l.proId === pro.proId);
    };
    expect(await fanOut()).toBe(false);

    const browse = async (who: Actor | null) => (await call(who, "GET", `/pros?country=US&limit=50&city=${encodeURIComponent(CITY)}`)).body.pros.some((p: { id: string }) => p.id === pro.proId);
    expect(await browse(customer)).toBe(false);
    expect(await browse(null)).toBe(true);

    // Only the blocker can lift it, and then everything works again.
    expect((await call(pro, "DELETE", `/blocks/${blocked.body.block.id}`)).status).toBe(404);
    expect((await call(customer, "GET", "/blocks")).body.blocks).toHaveLength(1);
    expect((await call(customer, "DELETE", `/blocks/${blocked.body.block.id}`)).status).toBe(204);
    expect((await call(pro, "POST", `/conversations/${conversationId}/messages`, { body: "hi" })).status).toBe(201);
    expect(await fanOut()).toBe(true);
    const booking = await book();
    expect(booking.status).toBe(201);
    // The pro can report a customer through the booking.
    expect((await call(pro, "POST", "/reports", { targetType: "booking", targetId: booking.body.booking.id, reason: "other" })).status).toBe(201);
  });

  it("blocks work from the pro side without leaking the customer's name, and 404 for strangers", async () => {
    const customer = await makeUser("customer");
    const pro = await makeUser("pro", { pro: true });
    const outsider = await makeUser("outsider", { pro: true });
    const requestId = (await call(customer, "POST", "/requests", job({ targetProId: pro.proId }))).body.request.id;
    expect((await call(outsider, "POST", "/blocks", { requestId })).status).toBe(404);
    expect((await call(customer, "POST", "/blocks", { requestId })).status).toBe(404);
    expect((await call(pro, "POST", "/blocks", { proId: pro.proId })).status).toBe(400);
    expect((await call(pro, "POST", "/blocks", {})).status).toBe(400);
    const b = await call(pro, "POST", "/blocks", { requestId });
    expect(b.body.block.label).toBe("Customer: Fix a tap");
    expect((await call(customer, "POST", "/requests", job({ targetProId: pro.proId }))).body.error).toBe("pro_unavailable");
  });

  it("hides quotes from a blocked pro and refuses to accept them", async () => {
    const { customer, pro, requestId } = await engaged();
    const quoteId = (await call(pro, "POST", `/requests/${requestId}/quote`, { priceMinMinor: 100 })).body.quote.id;
    const count = async () => (await call(customer, "GET", "/requests/mine")).body.requests.find((r: { id: string }) => r.id === requestId).quoteCount;
    expect(await count()).toBe(1);
    await call(customer, "POST", "/blocks", { proId: pro.proId });
    expect((await call(customer, "GET", `/requests/${requestId}`)).body.quotes).toHaveLength(0);
    expect(await count()).toBe(0);
    expect((await call(customer, "POST", `/quotes/${quoteId}/accept`)).status).toBe(409);
  });

  it("admin queue: 404 for others; remove content; suspend and unsuspend", async () => {
    const admin = await makeUser("admin", { admin: true });
    const { customer, pro, requestId, conversationId } = await engaged();
    const other = await makeUser("other");
    expect((await call(customer, "GET", "/admin/reports")).status).toBe(404);

    // A hired job with a bad review: removing it restores the rating.
    const q = (await call(pro, "POST", `/requests/${requestId}/quote`, { priceMinMinor: 100 })).body.quote.id;
    await call(customer, "POST", `/quotes/${q}/accept`);
    const reviewId = (await call(customer, "POST", `/requests/${requestId}/review`, { stars: 1, comment: "abuse" })).body.review.id;
    expect((await call(null, "GET", `/pros/${pro.proId}`)).body.pro.rating.count).toBe(1);
    await call(pro, "POST", "/reports", { targetType: "review", targetId: reviewId, reason: "inappropriate" });
    const open = async () => (await call(admin, "GET", "/admin/reports")).body.reports as { id: string; targetId: string }[];
    const find = async (targetId: string) => (await open()).find((r) => r.targetId === targetId)!;
    const rep = await find(reviewId);
    expect((await call(customer, "POST", `/admin/reports/${rep.id}/resolve`, { status: "reviewed" })).status).toBe(404);
    expect((await call(admin, "POST", `/admin/reports/${rep.id}/resolve`, { status: "dismissed", action: "remove_content" })).status).toBe(400);
    expect((await call(admin, "POST", `/admin/reports/${rep.id}/resolve`, { status: "reviewed", action: "remove_content" })).status).toBe(200);
    expect((await call(admin, "POST", `/admin/reports/${rep.id}/resolve`, { status: "reviewed" })).status).toBe(409);
    expect((await call(null, "GET", `/pros/${pro.proId}`)).body).toMatchObject({ reviews: [], pro: { rating: { count: 0 } } });

    // Two people report the pro; one decision closes both and suspends them.
    const msg = (await call(pro, "POST", `/conversations/${conversationId}/messages`, { body: "scam link" })).body.message.id;
    await call(customer, "POST", "/reports", { targetType: "message", targetId: msg, reason: "scam" });
    await call(admin, "POST", `/admin/reports/${(await find(msg)).id}/resolve`, { status: "reviewed", action: "remove_content" });
    const seen = (await call(customer, "GET", `/conversations/${conversationId}/messages`)).body.messages;
    expect(seen.at(-1).body).toBe("Message removed by ProsVault");
    for (const who of [customer, other]) await call(who, "POST", "/reports", { targetType: "pro", targetId: pro.proId, reason: "scam" });
    expect((await call(admin, "POST", `/admin/reports/${(await find(pro.proId)).id}/resolve`, { status: "reviewed", action: "suspend_user", note: "scam" })).status).toBe(200);
    expect(await find(pro.proId)).toBeUndefined();

    const login = () => call(null, "POST", "/auth/login", { email: pro.email, password: "correct horse battery" });
    expect((await call(pro, "GET", "/me")).status).toBe(401);
    expect(await login()).toMatchObject({ status: 403, body: { error: "account_suspended" } });
    expect((await call(null, "GET", `/pros/${pro.proId}`)).status).toBe(404);
    expect((await call(admin, "POST", `/admin/users/${pro.id}/unsuspend`)).status).toBe(200);
    expect((await login()).status).toBe(200);
    expect((await call(pro, "GET", "/me")).status).toBe(200);
  });

  it("deleting an account removes the person's data and takes them off the marketplace", async () => {
    const { customer, pro, requestId, conversationId } = await engaged();
    const { eq } = await import("drizzle-orm");
    await dbm.db
      .update(dbm.schema.proProfiles)
      .set({ payUpiVpa: "someone@bank", payRail: "zelle", payHandle: "someone@example.com", idProofKey: `kyc/${pro.id}/id.pdf`, photoKeys: [`portfolio/${pro.id}/a.jpg`], serviceAreas: ["12345"], baseLat: 1, baseLng: 2, serviceRadiusKm: 5 })
      .where(eq(dbm.schema.proProfiles.id, pro.proId));
    const theirs = [`kyc/${pro.id}/id.pdf`, `kyc/${pro.id}/older.pdf`, `portfolio/${pro.id}/a.jpg`, `job/${customer.id}/b.jpg`];
    const others = `portfolio/${randomUUID()}/keep.jpg`;
    for (const k of [...theirs, others]) stored.add(k);
    const publicly = async () => ({
      browse: (await call(null, "GET", `/pros?country=US&limit=50&city=${encodeURIComponent(CITY)}`)).body.pros.some((x: { id: string }) => x.id === pro.proId),
      sitemap: (await call(null, "GET", "/pros/sitemap")).body.pros.some((x: { id: string }) => x.id === pro.proId),
      profile: (await call(null, "GET", `/pros/${pro.proId}`)).status,
    });
    expect(await publicly()).toEqual({ browse: true, sitemap: true, profile: 200 });
    await call(customer, "POST", `/conversations/${conversationId}/messages`, { body: "my address is private" });
    expect((await call(pro, "POST", `/requests/${requestId}/quote`, { priceMinMinor: 100, message: "private note" })).body).toMatchObject({ quote: { status: "sent" } });
    expect((await call(customer, "POST", "/me/delete")).status).toBe(204);
    expect((await call(customer, "GET", "/me")).status).toBe(401);
    expect((await call(pro, "POST", "/me/delete")).status).toBe(204);

    const { db, schema } = dbm;
    const user = (await db.select().from(schema.users)).find((u) => u.id === customer.id)!;
    expect(user).toMatchObject({ displayName: "Deleted user", phone: "", passwordHash: "deleted" });
    const r = (await db.select().from(schema.serviceRequests)).find((x) => x.id === requestId)!;
    expect(r).toMatchObject({ status: "closed", title: "Deleted job", description: "", contactPhone: "", photoKeys: [] });
    const p = (await db.select().from(schema.proProfiles)).find((x) => x.id === pro.proId)!;
    expect(p).toMatchObject({ status: "paused", businessName: "Deleted pro", bio: "", city: "", idProofKey: null, payUpiVpa: null, payRail: null, payHandle: null, photoKeys: [], serviceAreas: [], baseLat: null, baseLng: null, serviceRadiusKm: null });
    const bodies = (await db.select().from(schema.messages)).filter((m) => m.conversationId === conversationId).map((m) => m.body);
    expect(bodies).toEqual(["Message deleted"]);
    // The quote row stays for the record, without its text.
    expect((await db.select().from(schema.quotes)).filter((q) => q.requestId === requestId)).toMatchObject([{ status: "withdrawn", message: "", priceMinMinor: 100 }]);

    expect(await publicly()).toEqual({ browse: false, sitemap: false, profile: 404 });
    const other = await makeUser("other");
    const posted = (await call(other, "POST", "/requests", job())).body.request.id;
    expect((await db.select().from(schema.leads)).some((l) => l.requestId === posted && l.proId === pro.proId)).toBe(false);
    expect((await call(other, "POST", "/requests", job({ targetProId: pro.proId }))).body.error).toBe("pro_unavailable");

    // Every uploaded file goes, not only the ones still referenced, and nobody else's.
    await vi.waitFor(() => expect([...stored]).toEqual([others]));
  });
});
