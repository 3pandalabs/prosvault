import { getTableName, type Table } from "drizzle-orm";
import Fastify, { type FastifyError, type FastifyInstance } from "fastify";
import { serializerCompiler, validatorCompiler } from "fastify-type-provider-zod";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// ProsVault must never return or store anyone's payment details. The routes run
// for real against a tiny fake db whose pro row still holds OLD saved values (the
// columns were not dropped), so a leak of any of them fails here.

const h = vi.hoisted(() => {
  Object.assign(process.env, {
    DATABASE_URL: "postgres://unused",
    JWT_SECRET: "test-secret-test-secret",
    PAYMENTS_ENABLED: "false",
    R2_ACCOUNT_ID: "x",
    R2_ACCESS_KEY_ID: "x",
    R2_SECRET_ACCESS_KEY: "x",
    R2_ENDPOINT: "https://r2.invalid",
  });
  return {
    rows: {} as Record<string, Record<string, unknown>[]>,
    /** Column defaults the real DB would fill in on insert. */
    defaults: {} as Record<string, Record<string, unknown>>,
    writes: [] as { table: string; values: Record<string, unknown> }[],
  };
});

vi.mock("../src/db/index.js", () => {
  // A chainable, awaitable query: the table named in from/insert/update picks the
  // rows; writes are recorded and echoed back by returning().
  const query = (initial?: Table) => {
    let table = initial ? getTableName(initial) : "";
    let written: Record<string, unknown> | null = null;
    const p: unknown = new Proxy(() => undefined, {
      get(_t, key) {
        if (key === "then") {
          const base = h.rows[table] ?? [];
          const out = written ? [{ ...(base[0] ?? h.defaults[table] ?? {}), ...written }] : base;
          return (resolve: (v: unknown) => void) => resolve(out);
        }
        return (arg: unknown) => {
          if (key === "from") table = getTableName(arg as Table);
          if ((key === "values" || key === "set") && !Array.isArray(arg)) {
            written = { ...(arg as Record<string, unknown>) };
            delete written.updatedAt;
            h.writes.push({ table, values: written });
          }
          return p;
        };
      },
    });
    return p;
  };
  const db = {
    select: () => query(),
    insert: (t: Table) => query(t),
    update: (t: Table) => query(t),
    delete: (t: Table) => query(t),
    transaction: (fn: (tx: unknown) => unknown) => fn(db),
  };
  return { db };
});

const UID = "11111111-1111-4111-8111-111111111111";
const PRO = "22222222-2222-4222-8222-222222222222";
const REQ = "33333333-3333-4333-8333-333333333333";
const QUOTE = "44444444-4444-4444-8444-444444444444";
const CAT = "55555555-5555-4555-8555-555555555555";
const SECRETS = ["oldsaved@upibank", "old-saved-handle"];
const now = new Date("2026-12-01T10:00:00Z");

const proRow = {
  id: PRO, userId: UID, country: "US", businessName: "Asha Repairs", bio: "", city: "Austin", serviceAreas: [],
  status: "active", verification: "verified", ratingAvg: 5, ratingCount: 1, jobsCompleted: 1, respondedLeadsCount: 0,
  fastResponseCount: 0, photoKeys: [], walletBalanceMinor: 0, serviceRadiusKm: null, baseLat: null, baseLng: null,
  createdAt: now, updatedAt: now,
  payUpiVpa: SECRETS[0], payRail: "zelle", payHandle: SECRETS[1],
};

let app: FastifyInstance;
let auth: { authorization: string };

beforeAll(async () => {
  const { authPlugin } = await import("../src/auth/plugin.js");
  const { signAccessToken } = await import("../src/auth/jwt.js");
  const { DomainError } = await import("../src/lib/errors.js");
  app = Fastify();
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  app.setErrorHandler((err: FastifyError, _req, reply) => {
    if (err instanceof DomainError) return reply.code(err.status).send({ error: err.message });
    return reply.code(err.validation ? 400 : 500).send({ error: err.message });
  });
  await app.register(authPlugin);
  await app.register((await import("../src/routes/pros.js")).proRoutes);
  await app.register((await import("../src/routes/bookings.js")).bookingRoutes);
  await app.register((await import("../src/routes/requests.js")).requestRoutes);
  auth = { authorization: `Bearer ${signAccessToken({ sub: UID })}` };
});

beforeEach(() => {
  h.writes.length = 0;
  h.rows = {
    users: [{ id: UID, country: "US", emailVerifiedAt: now, verifiedAt: now }],
    categories: [{ id: CAT, slug: "plumbing", name: "Plumbing" }],
    pro_categories: [{ proId: PRO, id: CAT, slug: "plumbing", name: "Plumbing" }],
    pro_profiles: [proRow],
    saved_pros: [{ pro: proRow }],
    reviews: [],
    referrals: [],
    leads: [{ leadCount: 1 }],
    service_requests: [
      { id: REQ, customerId: UID, categoryId: CAT, country: "US", title: "Fix tap", description: "", city: "Austin", area: null,
        budgetMinMinor: null, budgetMaxMinor: null, timing: "flexible", photoKeys: [], status: "matched", hiredProId: PRO,
        hiredQuoteId: QUOTE, expiresAt: now, createdAt: now },
    ],
    quotes: [
      { id: QUOTE, proId: PRO, businessName: "Asha Repairs", proVerified: true, ratingAvg: 5, ratingCount: 1, priceMinMinor: 5000,
        priceMaxMinor: 5000, lineItems: null, message: "", status: "accepted", createdAt: now },
    ],
    bookings: [
      { b: { id: QUOTE, proId: PRO, categoryId: CAT, country: "US", startAt: now, endAt: now, status: "confirmed", priceMinor: 5000, note: "", createdAt: now },
        categoryName: "Plumbing", businessName: "Asha Repairs", upiVpa: SECRETS[0], payRail: "zelle", payHandle: SECRETS[1] },
    ],
  };
});

function expectNoSecrets(body: string) {
  for (const s of SECRETS) expect(body).not.toContain(s);
}

describe("payment details are never returned", () => {
  it("owner pro view returns the old keys as null", async () => {
    const res = await app.inject({ url: "/pros/me", headers: auth });
    expect(res.statusCode).toBe(200);
    expectNoSecrets(res.body);
    expect(res.json().pro).toMatchObject({ businessName: "Asha Repairs", payUpiVpa: null, payRail: null, payHandle: null });
  });

  it("a confirmed, priced booking carries no payout or payment", async () => {
    const res = await app.inject({ url: "/bookings/mine", headers: auth });
    expect(res.statusCode).toBe(200);
    expectNoSecrets(res.body);
    expect(res.json().bookings[0]).toMatchObject({ status: "confirmed", payout: null, payment: null });
  });

  it("the owner's job detail with a hired pro has no payout data", async () => {
    h.rows.reviews = [{ reviewCount: 0 }];
    const res = await app.inject({ url: `/requests/${REQ}`, headers: auth });
    expect(res.statusCode).toBe(200);
    expectNoSecrets(res.body);
    expect(res.body).not.toMatch(/payout|payHandle|payRail|payUpiVpa|"payment"/);
    expect(res.json().quotes[0].status).toBe("accepted");
  });

  it.each(["/pros?country=US", `/pros/${PRO}`, "/me/saved-pros"])("public view %s has none", async (url) => {
    const res = await app.inject({ url, headers: auth });
    expect(res.statusCode).toBe(200);
    expectNoSecrets(res.body);
    expect(res.body).toContain("Asha Repairs");
    expect(res.body).not.toMatch(/payHandle|payRail|payUpiVpa/);
  });
});

describe("old app builds that still send payment details", () => {
  const create = { businessName: "Asha", city: "Austin", categoryIds: [CAT] };
  const stored = () => h.writes.filter((w) => w.table === "pro_profiles");

  it.each([
    { payRail: "venmo", payHandle: "asha-pays" },
    { payUpiVpa: "asha@bank" },
    // Would have been a 400 before; now ignored like the rest.
    { payRail: "bitcoin", payHandle: 42, payUpiVpa: "not a vpa" },
  ])("POST /pros succeeds and stores none of %o", async (legacy) => {
    h.rows.pro_profiles = []; // not a pro yet
    h.defaults.pro_profiles = { ...proRow, payUpiVpa: null, payRail: null, payHandle: null };
    const res = await app.inject({ method: "POST", url: "/pros", headers: auth, payload: { ...create, ...legacy } });
    expect(res.statusCode).toBe(201);
    expect(res.json().pro).toMatchObject({ businessName: "Asha", payUpiVpa: null, payRail: null, payHandle: null });
    expect(stored()).toHaveLength(1);
    expect(stored()[0].values).toMatchObject({ businessName: "Asha", country: "US" });
    for (const k of ["payUpiVpa", "payRail", "payHandle"]) expect(stored()[0].values).not.toHaveProperty(k);
  });

  it("PATCH /pros/me succeeds, applies the real change and stores none of it", async () => {
    const res = await app.inject({
      method: "PATCH", url: "/pros/me", headers: auth,
      payload: { city: "Dallas", payRail: "venmo", payHandle: "asha-pays", payUpiVpa: "asha@bank" },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().pro).toMatchObject({ city: "Dallas", payRail: null, payHandle: null, payUpiVpa: null });
    expect(res.body).not.toContain("asha-pays");
    expect(stored()).toHaveLength(1);
    expect(stored()[0].values).toEqual({ city: "Dallas" });
  });
});

describe("referrals while payments are off", () => {
  it("an invited pro still qualifies, with no lead credit and nothing left owed", async () => {
    h.rows.pro_profiles = [];
    h.defaults.pro_profiles = proRow;
    h.rows.referrals = [{ id: QUOTE, referrerId: REQ, referredId: UID, status: "pending" }];
    const res = await app.inject({
      method: "POST", url: "/pros", headers: auth, payload: { businessName: "Asha", city: "Austin", categoryIds: [CAT] },
    });
    expect(res.statusCode).toBe(201);
    expect(h.writes.filter((w) => w.table === "wallet_entries")).toHaveLength(0);
    const set = Object.assign({}, ...h.writes.filter((w) => w.table === "referrals").map((w) => w.values));
    expect(set).toMatchObject({ status: "qualified", referrerRewardMinor: 0, referredRewardMinor: 0 });
    expect(set).toHaveProperty("referredPaidAt");
    expect(set).toHaveProperty("referrerPaidAt");
  });
});
