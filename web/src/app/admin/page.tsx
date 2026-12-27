"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ShieldCheck, Lock, Users, Briefcase, Inbox, FileText, Star } from "lucide-react";
import { useAuth } from "@/lib/session";
import { adminKyc, adminStats, type AdminStats, type KycVerification } from "@/lib/adminApi";
import { adminReports } from "@/lib/safetyApi";
import { formatMinor } from "@/lib/format";
import { Badge, Button, Card, Spinner } from "@/components/ui";

const STATUSES: KycVerification[] = ["pending", "verified", "rejected", "unverified"];

const pct = (n: number) => `${(n * 100).toFixed(1)}%`;
const int = (n: number) => n.toLocaleString("en-US");

// A compact headline metric tile. (No Stat primitive in ui.tsx yet — keep it local.)
function StatTile({ icon, label, value, sub }: { icon?: React.ReactNode; label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl border border-line bg-card p-4 shadow-sm">
      <div className="flex items-center gap-1.5 text-xs font-medium text-fg-muted">
        {icon}
        <span>{label}</span>
      </div>
      <div className="mt-1 text-2xl font-semibold tabular-nums">{value}</div>
      {sub && <div className="mt-0.5 text-xs text-fg-muted">{sub}</div>}
    </div>
  );
}

// A labelled numeric row (used inside section cards).
function Row({ label, value, tone }: { label: string; value: string; tone?: "muted" | "default" }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1 text-sm">
      <span className="text-fg-muted">{label}</span>
      <span className={tone === "muted" ? "text-fg-muted tabular-nums" : "font-medium tabular-nums"}>{value}</span>
    </div>
  );
}

// A tiny div-based bar list for "by status" style breakdowns (no chart lib).
function BarList({ items }: { items: { label: string; value: number }[] }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <div className="space-y-1.5">
      {items.map((it) => (
        <div key={it.label} className="flex items-center gap-2 text-sm">
          <span className="w-24 shrink-0 text-fg-muted">{it.label}</span>
          <div className="h-2 flex-1 overflow-hidden rounded-full bg-bg-subtle">
            <div className="h-full rounded-full bg-accent" style={{ width: `${(it.value / max) * 100}%` }} />
          </div>
          <span className="w-10 shrink-0 text-right font-medium tabular-nums">{int(it.value)}</span>
        </div>
      ))}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-fg-muted">{title}</h2>
      {children}
    </section>
  );
}

// "IN ₹x · US $y" for a by-currency money pair (minor units).
const money2 = (m: { IN: number; US: number }) => `${formatMinor(m.IN, "IN")} · ${formatMinor(m.US, "US")}`;

export default function AdminHomePage() {
  const { me, loading } = useAuth();
  const router = useRouter();
  const isAdmin = me?.user.isPlatformAdmin === true;
  const [counts, setCounts] = useState<Partial<Record<KycVerification, number>> | null>(null);
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [statsError, setStatsError] = useState(false);
  const [openReports, setOpenReports] = useState<number | null>(null);

  useEffect(() => {
    if (!loading && !me) router.replace("/login?next=/admin");
  }, [loading, me, router]);

  useEffect(() => {
    if (!isAdmin) return;
    let live = true;
    Promise.all(STATUSES.map((s) => adminKyc(s).then((r) => [s, r.pros.length] as const).catch(() => [s, 0] as const)))
      .then((pairs) => {
        if (live) setCounts(Object.fromEntries(pairs) as Partial<Record<KycVerification, number>>);
      })
      .catch(() => {
        if (live) setCounts({});
      });
    adminStats()
      .then((s) => live && setStats(s))
      .catch(() => live && setStatsError(true));
    adminReports("open")
      .then((r) => live && setOpenReports(r.reports.length))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [isAdmin]);

  if (loading || !me) return <Spinner />;

  // Logged in but not a platform admin — show a clean, detail-free message.
  if (!isAdmin) {
    return (
      <main className="mx-auto max-w-lg px-4 py-20 text-center">
        <Lock className="mx-auto mb-3 h-8 w-8 text-fg-muted" />
        <h1 className="text-xl font-semibold">Not authorized</h1>
        <p className="mt-2 text-sm text-fg-muted">You don&apos;t have access to this page.</p>
        <Link href="/dashboard" className="mt-4 inline-block text-sm font-medium text-accent-strong hover:underline">
          Back to dashboard
        </Link>
      </main>
    );
  }

  const m = stats?.money;
  const moneyAllZero =
    !!m &&
    [
      m.walletBalanceTotalMinor,
      m.topupsTotalMinor,
      m.gstCollectedMinor,
      m.leadChargeRevenueMinor,
    ].every((v) => v.IN === 0 && v.US === 0);

  return (
    <main className="mx-auto max-w-5xl px-4 py-10">
      <div className="mb-2 flex items-center gap-2">
        <ShieldCheck className="h-6 w-6 text-accent-strong" />
        <h1 className="text-2xl font-semibold">Admin</h1>
      </div>
      <p className="mb-6 text-sm text-fg-muted">Platform administration tools.</p>

      {/* KYC review card (keeps the link to the queue) */}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-semibold">KYC review</h2>
            <p className="text-sm text-fg-muted">Review pro ID submissions and verify or reject them.</p>
          </div>
          <Link href="/admin/kyc">
            <Button>Open review queue</Button>
          </Link>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {STATUSES.map((s) => (
            <Link key={s} href={`/admin/kyc?status=${s}`}>
              <Badge tone={s === "pending" ? "amber" : s === "verified" ? "green" : s === "rejected" ? "red" : "neutral"}>
                {s}: {counts ? (counts[s] ?? 0) : "…"}
              </Badge>
            </Link>
          ))}
        </div>
      </Card>

      <Card className="mt-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-semibold">Reports</h2>
            <p className="text-sm text-fg-muted">
              {openReports === null ? "Content and people reported by users." : `${openReports} open. Content and people reported by users.`}
            </p>
          </div>
          <Link href="/admin/reports">
            <Button>Open reports</Button>
          </Link>
        </div>
      </Card>

      {/* Stats dashboard */}
      {!stats && !statsError && <Spinner />}
      {statsError && <p className="mt-8 text-sm text-fg-muted">Couldn&apos;t load platform stats.</p>}

      {stats && (
        <>
          {/* Headline tiles */}
          <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            <StatTile icon={<Users className="h-3.5 w-3.5" />} label="Users" value={int(stats.users.total)} sub={`${int(stats.users.emailVerified)} verified`} />
            <StatTile icon={<Briefcase className="h-3.5 w-3.5" />} label="Pros" value={int(stats.pros.total)} sub={`${int(stats.pros.active)} active`} />
            <StatTile icon={<Inbox className="h-3.5 w-3.5" />} label="Open requests" value={int(stats.requests.byStatus.open)} sub={`${int(stats.requests.total)} all time`} />
            <StatTile icon={<FileText className="h-3.5 w-3.5" />} label="Quotes" value={int(stats.quotes.total)} sub={`${pct(stats.quotes.acceptanceRate)} accepted`} />
            <StatTile icon={<Star className="h-3.5 w-3.5" />} label="Avg rating" value={stats.reviews.total ? stats.reviews.avgStars.toFixed(2) : "—"} sub={`${int(stats.reviews.total)} reviews`} />
          </div>

          <Section title="Marketplace">
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              <Card>
                <h3 className="mb-2 font-semibold">Pros</h3>
                <Row label="Active" value={int(stats.pros.active)} />
                <Row label="Paused" value={int(stats.pros.paused)} />
                <Row label="Verified" value={int(stats.pros.verified)} />
                <Row label="Pending KYC" value={int(stats.pros.pendingKyc)} />
                <Row label="Unverified" value={int(stats.pros.unverified)} />
                <Row label="No leads yet (supply slack)" value={int(stats.pros.withNoLeads)} tone="muted" />
                <Row label="By country" value={`IN ${int(stats.pros.byCountry.IN)} · US ${int(stats.pros.byCountry.US)}`} tone="muted" />
              </Card>

              <Card>
                <h3 className="mb-2 font-semibold">Requests by status</h3>
                <BarList
                  items={[
                    { label: "Open", value: stats.requests.byStatus.open },
                    { label: "Matched", value: stats.requests.byStatus.matched },
                    { label: "Closed", value: stats.requests.byStatus.closed },
                    { label: "Expired", value: stats.requests.byStatus.expired },
                  ]}
                />
                <div className="mt-3 border-t border-line pt-2">
                  <Row label="Open, no quotes (unanswered)" value={int(stats.requests.openWithNoQuotes)} />
                  <Row label="By country" value={`IN ${int(stats.requests.byCountry.IN)} · US ${int(stats.requests.byCountry.US)}`} tone="muted" />
                </div>
              </Card>

              <Card>
                <h3 className="mb-2 font-semibold">Leads</h3>
                <BarList
                  items={[
                    { label: "Available", value: stats.leads.byStatus.available },
                    { label: "Unlocked", value: stats.leads.byStatus.unlocked },
                    { label: "Passed", value: stats.leads.byStatus.passed },
                    { label: "Expired", value: stats.leads.byStatus.expired },
                  ]}
                />
                <div className="mt-3 border-t border-line pt-2">
                  <Row label="Unlock rate" value={pct(stats.leads.unlockRate)} />
                </div>
              </Card>

              <Card>
                <h3 className="mb-2 font-semibold">Top categories</h3>
                {stats.topCategories.length ? (
                  <BarList items={stats.topCategories.map((c) => ({ label: c.name, value: c.count }))} />
                ) : (
                  <p className="text-sm text-fg-muted">No requests yet.</p>
                )}
              </Card>

              <Card>
                <h3 className="mb-2 font-semibold">Top cities</h3>
                {stats.topCities.length ? (
                  <BarList items={stats.topCities.map((c) => ({ label: c.city, value: c.count }))} />
                ) : (
                  <p className="text-sm text-fg-muted">No requests yet.</p>
                )}
              </Card>
            </div>
          </Section>

          <Section title="Engagement">
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              <Card>
                <h3 className="mb-2 font-semibold">New signups</h3>
                <Row label="Last 7 days" value={int(stats.users.newLast7d)} />
                <Row label="Last 30 days" value={int(stats.users.newLast30d)} />
                <Row label="New pros (7d)" value={int(stats.pros.newLast7d)} tone="muted" />
              </Card>
              <Card>
                <h3 className="mb-2 font-semibold">New requests</h3>
                <Row label="Last 7 days" value={int(stats.requests.newLast7d)} />
                <Row label="Last 30 days" value={int(stats.requests.newLast30d)} />
              </Card>
              <Card>
                <h3 className="mb-2 font-semibold">Funnel</h3>
                <Row label="Quote acceptance rate" value={pct(stats.quotes.acceptanceRate)} />
                <Row label="Avg quotes / request" value={stats.quotes.avgPerRequest.toFixed(2)} />
                <Row label="Requests matched rate" value={pct(stats.conversion.requestsMatchedRate)} />
              </Card>
            </div>
          </Section>

          <Section title="Money">
            <Card>
              {moneyAllZero && (
                <p className="mb-3 text-sm text-fg-muted">
                  Payments are off — the marketplace is free, so top-ups and lead charges are all zero. These totals reflect real money once
                  <code className="mx-1 rounded bg-bg-subtle px-1 py-0.5 text-xs">PAYMENTS_ENABLED</code>
                  is on.
                </p>
              )}
              <div className="grid gap-x-8 sm:grid-cols-2">
                <div>
                  <Row label="Wallet balance held" value={money2(stats.money.walletBalanceTotalMinor)} />
                  <Row label="Lead-charge revenue" value={money2(stats.money.leadChargeRevenueMinor)} />
                </div>
                <div>
                  <Row label="Top-ups (count)" value={`IN ${int(stats.money.topupsCount.IN)} · US ${int(stats.money.topupsCount.US)}`} />
                  <Row label="Top-ups (total)" value={money2(stats.money.topupsTotalMinor)} />
                  <Row label="GST collected" value={money2(stats.money.gstCollectedMinor)} />
                </div>
              </div>
            </Card>
          </Section>

          <Section title="Recent activity">
            <div className="grid gap-4 md:grid-cols-2">
              <Card>
                <h3 className="mb-2 font-semibold">Latest signups</h3>
                {stats.recent.signups.length ? (
                  <ul className="space-y-1.5 text-sm">
                    {stats.recent.signups.map((s, i) => (
                      <li key={i} className="flex items-center justify-between gap-3">
                        <span className="truncate">{s.displayName || "—"}</span>
                        <span className="shrink-0 text-xs text-fg-muted">
                          {s.country} · {new Date(s.createdAt).toLocaleDateString()}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-fg-muted">No signups yet.</p>
                )}
              </Card>
              <Card>
                <h3 className="mb-2 font-semibold">Latest requests</h3>
                {stats.recent.requests.length ? (
                  <ul className="space-y-1.5 text-sm">
                    {stats.recent.requests.map((rq, i) => (
                      <li key={i} className="flex items-center justify-between gap-3">
                        <span className="truncate">{rq.title}</span>
                        <span className="shrink-0 text-xs text-fg-muted">
                          {rq.city} · {rq.status}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-fg-muted">No requests yet.</p>
                )}
              </Card>
            </div>
          </Section>
        </>
      )}
    </main>
  );
}
