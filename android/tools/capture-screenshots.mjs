// Takes the Play phone screenshots (1080x1920) from a LOCAL run with made-up data.
//
//   cd api && npm ci ; cd ../web && npm ci ; cd ../android/tools && npm install
//   npm run screenshots
//
// It builds the web app against a local API, starts an in-memory Postgres
// (PGlite, no Docker), migrates and seeds it, creates sample customers and pros,
// and photographs the real pages. Nothing touches production. Re-run it after any
// visible change to the web app, before uploading screenshots.
//
// Env: STORE_DIR (output), CHROME (browser path), SKIP_BUILD=1 (reuse the last build).
// The build leaves web/.next pointing at localhost: never deploy that folder.
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { chromium } from "playwright-core";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = join(process.env.STORE_DIR ?? "./store", "phone-screenshots");
const CHROME = process.env.CHROME ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
const [PG, API, WEB] = [5498, 8098, 3098];
const apiUrl = `http://localhost:${API}`;
const webUrl = `http://localhost:${WEB}`;
const PASSWORD = "local-demo-only-1";

const apiEnv = {
  ...process.env,
  DATABASE_URL: `postgres://postgres:postgres@127.0.0.1:${PG}/postgres`,
  PORT: String(API),
  JWT_SECRET: "local-screenshots-only-secret",
  WEB_ORIGIN: webUrl,
  R2_ACCOUNT_ID: "x", R2_ACCESS_KEY_ID: "x", R2_SECRET_ACCESS_KEY: "x", R2_ENDPOINT: "http://127.0.0.1:9",
  PAYMENTS_ENABLED: "false",
  NEW_USER_ALERT_EMAIL: "off", SMTP_USER: "", SMTP_PASS: "", MAILER_URL: "", MAILER_TOKEN: "", TURNSTILE_SECRET: "",
};
const webEnv = { ...process.env, NEXT_PUBLIC_API_URL: apiUrl, NEXT_PUBLIC_SITE_URL: webUrl, NEXT_PUBLIC_TURNSTILE_SITE_KEY: "" };

const running = [];
const node = (cwd, args, env) => spawn(process.execPath, args, { cwd: join(root, cwd), env, stdio: ["ignore", "ignore", "inherit"] });
const run = (cwd, args, env) =>
  new Promise((ok, no) => node(cwd, args, env).on("exit", (c) => (c === 0 ? ok() : no(new Error(`${args.join(" ")} exited ${c}`)))));
const start = (cwd, args, env) => running.push(node(cwd, args, env));
async function up(url) {
  for (let i = 0; i < 120; i++) {
    if (await fetch(url).then((r) => r.status < 500, () => false)) return;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`${url} did not start`);
}

async function call(token, method, path, body) {
  const r = await fetch(apiUrl + path, {
    method,
    headers: { ...(body ? { "content-type": "application/json" } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${JSON.stringify(j)}`);
  return j;
}

// Everything here is invented. Phone numbers are reserved or impossible ones.
const DEMO = {
  US: {
    dir: "en-US", city: "Springfield", area: "12345", phone: "+1 212 555 0100", money: 100,
    pros: [
      ["Sample Plumbing Co", "Taps, leaks, water heaters and bathroom fittings. Clear quotes before any work starts.", ["plumbing"]],
      ["Example Electric", "Lights, sockets, panels and fault finding for homes and small shops.", ["electrical"]],
      ["Demo Home Cleaning", "Regular and one-time deep cleaning. We bring our own supplies.", ["home-cleaning"]],
    ],
    quote: [120, 160], second: [140, 190],
  },
  IN: {
    dir: "en-IN", city: "Pune", area: "Demo Nagar", phone: "+91 00000 00000", money: 100,
    pros: [
      ["Sample Plumbing Works", "Taps, leaks, geysers and bathroom fittings. Clear quotes before any work starts.", ["plumbing"]],
      ["Example Electricals", "Fans, lights, switchboards and fault finding for homes and small shops.", ["electrical"]],
      ["Demo Deep Cleaning", "Regular and one-time deep cleaning. We bring our own supplies.", ["home-cleaning"]],
    ],
    quote: [600, 900], second: [750, 1100],
  },
};

async function seedCountry(pg, country) {
  const d = DEMO[country];
  const cats = (await call(null, "GET", "/categories")).categories;
  const cat = (slug) => cats.find((c) => c.slug === slug).id;
  const signup = async (email, displayName) => {
    const r = await call(null, "POST", "/auth/signup", { email, password: PASSWORD, displayName, phone: DEMO.US.phone.replaceAll(" ", ""), country, acceptedTerms: true });
    await pg.query("update users set email_verified_at = now(), phone = $2 where id = $1", [r.user.id, d.phone]);
    return { email, token: r.accessToken };
  };
  const lc = country.toLowerCase();
  const pros = [];
  for (const [i, [businessName, bio, slugs]] of d.pros.entries()) {
    const u = await signup(`pro${i}-${lc}@example.com`, businessName);
    const { pro } = await call(u.token, "POST", "/pros", { businessName, bio, country, city: d.city, serviceAreas: [d.area], categoryIds: slugs.map(cat) });
    pros.push({ ...u, id: pro.id });
  }
  const second = await signup(`pro9-${lc}@example.com`, "Another Sample Pro");
  await call(second.token, "POST", "/pros", { businessName: "Another Sample Pro", bio: "Small plumbing jobs, evenings and weekends.", country, city: d.city, serviceAreas: [d.area], categoryIds: [cat("plumbing")] });

  const customer = await signup(`customer-${lc}@example.com`, "Demo Customer");
  const job = await call(customer.token, "POST", "/requests", {
    categoryId: cat("plumbing"), title: "Kitchen tap is leaking", description: "The tap drips all day and the cupboard below gets wet. I'm home after 5 pm on weekdays.",
    city: d.city, area: d.area, timing: "within_week", contactName: "Demo Customer", contactPhone: d.phone,
  });
  const requestId = job.request.id;
  const answer = async (p, [lo, hi], message) => {
    const lead = (await call(p.token, "GET", "/leads/mine")).leads[0];
    await call(p.token, "POST", `/leads/${lead.id}/unlock`);
    await call(p.token, "POST", `/requests/${requestId}/quote`, { priceMinMinor: lo * d.money, priceMaxMinor: hi * d.money, message });
  };
  await answer(second, d.second, "I can come on Saturday morning.");
  await answer(pros[0], d.quote, "Looks like a worn washer. The price includes parts. I can come tomorrow after 5.");

  const conv = (await call(pros[0].token, "POST", `/requests/${requestId}/conversation`, {})).conversation.id;
  const say = (u, body) => call(u.token, "POST", `/conversations/${conv}/messages`, { body });
  await say(pros[0], "Hi! Is the drip from the spout or from the handle?");
  await say(customer, "From the spout. It started last week.");
  await say(pros[0], "Thanks. That's usually a small fix. I can come tomorrow at 5:30.");
  await say(customer, "That works. See you then.");

  // One open lead for the pro's own screen.
  await call(customer.token, "POST", "/requests", {
    categoryId: cat("electrical"), title: "Install two ceiling fans", description: "Two bedrooms. The wiring is already there.",
    city: d.city, area: d.area, timing: "flexible", contactName: "Demo Customer", contactPhone: d.phone,
  });
  return { d, country, customer, pros, requestId };
}

async function capture(browser, { d, country, customer, pros, requestId }) {
  const dir = join(OUT, d.dir);
  mkdirSync(dir, { recursive: true });
  const session = async (email) => {
    const ctx = await browser.newContext({ viewport: { width: 360, height: 640 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, locale: d.dir });
    const page = await ctx.newPage();
    if (email) {
      await page.goto(`${webUrl}/login`);
      await page.fill("#email", email);
      await page.fill("#password", PASSWORD);
      await page.click("form button[type=submit]");
      await page.waitForURL("**/dashboard");
    }
    return page;
  };
  const shot = async (page, name, path, ready, before) => {
    if (path) await page.goto(webUrl + path, { waitUntil: "networkidle" });
    if (ready) await page.locator("main").getByText(ready).first().waitFor();
    if (before) await before();
    await page.waitForTimeout(500);
    await page.screenshot({ path: join(dir, `${name}.png`) });
    console.log(`${d.dir}/${name}.png`);
  };
  // Puts the element near the top, below the sticky header.
  const scrollTo = (page, text) => page.locator("main").getByText(text).first().evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 90));

  const guest = await session();
  await shot(guest, "1-find-pros", `/pros?country=${country}`, d.pros[0][0]);
  const me = await session(customer.email);
  await shot(me, "2-post-a-job", "/post", "Post a job");
  await shot(me, "3-compare-quotes", `/dashboard/requests/${requestId}`, "worn washer", () => scrollTo(me, /^Quotes/));
  await shot(me, "4-chat", null, null, async () => {
    const card = me.locator("div", { hasText: d.pros[0][0] }).filter({ has: me.getByRole("button", { name: "Message" }) }).last();
    await card.getByRole("button", { name: "Message" }).click();
    await me.getByText("See you then").waitFor();
  });
  await shot(me, "5-pro-profile", `/pros/${pros[0].id}`, d.pros[0][0]);
  const pro = await session(pros[1].email);
  await shot(pro, "6-pro-leads", "/dashboard/leads", "ceiling fans");
}

let pg, server, browser;
try {
  if (!process.env.SKIP_BUILD) await run("web", ["node_modules/next/dist/bin/next", "build", "--webpack"], webEnv);
  pg = await PGlite.create();
  server = new PGLiteSocketServer({ db: pg, port: PG, host: "127.0.0.1", maxConnections: 20 });
  await server.start();
  const tsx = "node_modules/tsx/dist/cli.mjs";
  await run("api", [tsx, "src/db/migrate.ts"], apiEnv);
  await run("api", [tsx, "src/db/seed.ts"], apiEnv);
  // One pool connection: PGlite is a single session, and parallel clients can mix up parameters.
  start("api", ["--import", "tsx", "--input-type=module", "-e",
    `import { pool } from "./src/db/index.ts"; pool.options.max = 1; const { buildApp } = await import("./src/app.ts"); await (await buildApp()).listen({ port: ${API}, host: "127.0.0.1" });`], apiEnv);
  start("web", ["node_modules/next/dist/bin/next", "start", "-p", String(WEB)], webEnv);
  await Promise.all([up(`${apiUrl}/categories`), up(webUrl)]);
  browser = await chromium.launch({ executablePath: CHROME, headless: true });
  for (const c of ["US", "IN"]) await capture(browser, await seedCountry(pg, c));
} finally {
  await browser?.close();
  for (const p of running) p.kill();
  await server?.stop();
  await pg?.close();
}
process.exit(process.exitCode ?? 0);
