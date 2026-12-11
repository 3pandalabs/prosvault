"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, errorMessage, type WalletView } from "@/lib/api";
import { formatMinor } from "@/lib/format";
import { useAuth } from "@/lib/session";
import { Alert, Badge, Card, Spinner } from "@/components/ui";

export default function WalletPage() {
  const { me, loading } = useAuth();
  const router = useRouter();
  const [w, setW] = useState<WalletView | null>(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    if (!loading && !me) router.replace("/login?next=/wallet");
    if (!loading && me && !me.pro) router.replace("/pro/onboard");
  }, [loading, me, router]);

  useEffect(() => {
    if (me?.pro) api.wallet().then(setW).catch((e) => setErr(errorMessage(e)));
  }, [me]);

  if (loading || !me) return <Spinner />;
  if (err) return <main className="mx-auto max-w-2xl px-4 py-12"><Alert>{err}</Alert></main>;
  if (!w) return <Spinner />;

  const country = me.user.country;

  return (
    <main className="mx-auto max-w-2xl px-4 py-10">
      <h1 className="text-2xl font-semibold">Lead wallet</h1>

      <Card className="mt-5">
        <p className="text-sm text-fg-muted">Balance</p>
        <p className="text-3xl font-semibold">{formatMinor(w.balanceMinor, country)}</p>
        {!w.paymentsEnabled && (
          <div className="mt-3">
            <Alert tone="success">Leads are free right now — no credits needed. We&apos;ll add top-ups before charging begins.</Alert>
          </div>
        )}
      </Card>

      {w.paymentsEnabled && (
        <Card className="mt-4">
          <h2 className="font-semibold">Top up</h2>
          <p className="mt-1 text-sm text-fg-muted">
            Minimum {formatMinor(w.minTopupMinor, country)}. Online top-ups are coming soon.
          </p>
        </Card>
      )}

      <h2 className="mb-3 mt-8 text-lg font-semibold">History</h2>
      {w.entries.length === 0 ? (
        <Card className="text-center text-fg-muted">No wallet activity yet.</Card>
      ) : (
        <Card className="overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead className="border-b border-line text-left text-fg-muted">
              <tr>
                <th className="px-4 py-2 font-medium">Date</th>
                <th className="px-4 py-2 font-medium">Type</th>
                <th className="px-4 py-2 font-medium">Note</th>
                <th className="px-4 py-2 text-right font-medium">Amount</th>
                <th className="px-4 py-2 text-right font-medium">Balance</th>
              </tr>
            </thead>
            <tbody>
              {w.entries.map((e) => (
                <tr key={e.id} className="border-b border-line/60">
                  <td className="px-4 py-2 text-fg-muted">{new Date(e.createdAt).toLocaleDateString()}</td>
                  <td className="px-4 py-2">
                    <Badge tone={e.amountMinor >= 0 ? "green" : "neutral"}>{e.kind}</Badge>
                  </td>
                  <td className="px-4 py-2 text-fg-muted">{e.note ?? "—"}</td>
                  <td className={`px-4 py-2 text-right ${e.amountMinor >= 0 ? "text-green-600" : ""}`}>
                    {e.amountMinor >= 0 ? "+" : ""}
                    {formatMinor(e.amountMinor, country)}
                  </td>
                  <td className="px-4 py-2 text-right">{formatMinor(e.balanceAfterMinor, country)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </main>
  );
}
