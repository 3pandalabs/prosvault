"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ShieldCheck, Lock } from "lucide-react";
import { useAuth } from "@/lib/session";
import { adminKyc, type KycVerification } from "@/lib/adminApi";
import { Badge, Button, Card, Spinner } from "@/components/ui";

const STATUSES: KycVerification[] = ["pending", "verified", "rejected", "unverified"];

export default function AdminHomePage() {
  const { me, loading } = useAuth();
  const router = useRouter();
  const isAdmin = me?.user.isPlatformAdmin === true;
  const [counts, setCounts] = useState<Partial<Record<KycVerification, number>> | null>(null);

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

  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <div className="mb-2 flex items-center gap-2">
        <ShieldCheck className="h-6 w-6 text-accent-strong" />
        <h1 className="text-2xl font-semibold">Admin</h1>
      </div>
      <p className="mb-6 text-sm text-fg-muted">Platform administration tools.</p>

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
    </main>
  );
}
