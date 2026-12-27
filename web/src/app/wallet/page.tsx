"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ApiError, errorMessage } from "@/lib/api";
import { formatMinor } from "@/lib/format";
import {
  paymentsApi,
  previewGst,
  type Invoice,
  type TopupResponse,
  type WalletViewExt,
} from "@/lib/paymentsApi";
import { useAuth } from "@/lib/session";
import { TERMS } from "@/lib/terms";
import { Alert, Badge, Button, Card, Input, Spinner } from "@/components/ui";

// Razorpay Checkout is loaded from the gateway's CDN at runtime (external script;
// only ever loaded once the pro starts an IN top-up). Minimal typing for it.
type RazorpayCtor = new (opts: Record<string, unknown>) => { open: () => void };
declare global {
  interface Window {
    Razorpay?: RazorpayCtor;
  }
}

const RAZORPAY_SRC = "https://checkout.razorpay.com/v1/checkout.js";
const RAZORPAY_KEY_FALLBACK = process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID ?? "";

function loadScript(src: string): Promise<boolean> {
  return new Promise((resolve) => {
    if (document.querySelector(`script[src="${src}"]`)) return resolve(true);
    const s = document.createElement("script");
    s.src = src;
    s.onload = () => resolve(true);
    s.onerror = () => resolve(false);
    document.body.appendChild(s);
  });
}

export default function WalletPage() {
  const { me, loading } = useAuth();
  const router = useRouter();
  const [w, setW] = useState<WalletViewExt | null>(null);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [gstNumber, setGstNumber] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const [amount, setAmount] = useState(""); // major units, as typed
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (!loading && !me) router.replace("/login?next=/wallet");
    if (!loading && me?.paymentsEnabled && !me.pro) router.replace("/pro/onboard");
  }, [loading, me, router]);

  function refreshWallet() {
    paymentsApi.wallet().then(setW).catch((e) => setErr(errorMessage(e)));
  }

  useEffect(() => {
    if (!me?.pro || !me.paymentsEnabled) return;
    refreshWallet();
    paymentsApi
      .invoices()
      .then((r) => {
        setInvoices(r.invoices);
        setGstNumber(r.gstNumber);
      })
      .catch(() => {
        /* invoices are non-critical; ignore */
      });
    // Stripe redirects back with ?topup=success|cancelled.
    const q = new URLSearchParams(window.location.search).get("topup");
    if (q === "success") setNotice("Payment received — your balance will update within a minute.");
    else if (q === "cancelled") setNotice("Top-up cancelled. Nothing was charged.");
  }, [me]);

  if (loading || !me) return <Spinner />;
  // Free mode: no balance, top-up or history, just say so.
  if (!me.paymentsEnabled || (w && !w.paymentsEnabled)) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-12">
        <Card className="text-center">
          <h1 className="text-2xl font-semibold">ProsVault is free right now</h1>
          <p className="mt-2 text-sm text-fg-muted">There is nothing to top up. {TERMS.free}</p>
          <Link href="/dashboard" className="mt-4 inline-block text-sm font-medium text-accent-strong hover:underline">
            Go to your dashboard
          </Link>
        </Card>
      </main>
    );
  }
  if (err) return <main className="mx-auto max-w-2xl px-4 py-12"><Alert>{err}</Alert></main>;
  if (!w) return <Spinner />;

  const country = me.user.country;
  const amountMinor = Math.round((Number.parseFloat(amount) || 0) * 100);
  const valid = amountMinor >= w.minTopupMinor;
  const preview = valid ? previewGst(amountMinor, w.gstRateBps) : null;

  async function startTopup() {
    setErr("");
    setNotice("");
    if (!valid) {
      setErr(`Minimum top-up is ${formatMinor(w!.minTopupMinor, country)}.`);
      return;
    }
    setBusy(true);
    try {
      const res: TopupResponse = await paymentsApi.topup(amountMinor);
      if (res.provider === "stripe") {
        const url = res.stripe?.checkoutUrl || res.redirectUrl;
        if (!url) throw new Error("no_checkout_url");
        window.location.href = url; // hosted Stripe Checkout
        return;
      }
      if (res.provider === "razorpay") {
        const ok = await loadScript(RAZORPAY_SRC);
        if (!ok || !window.Razorpay) throw new Error("razorpay_load_failed");
        const rzp = new window.Razorpay({
          key: res.razorpay?.keyId || RAZORPAY_KEY_FALLBACK,
          order_id: res.razorpay?.orderId,
          amount: res.totalMinor,
          currency: res.currency,
          name: "ProsVault",
          description: "Lead credits top-up",
          prefill: { name: me!.user.displayName, email: me!.user.email, contact: me!.user.phone },
          theme: { color: "#2563eb" },
          handler: () => {
            // The wallet is credited by the signed webhook, not here. Just tell
            // the pro and re-fetch; the balance appears once the webhook lands.
            setNotice("Payment received — your balance will update within a minute.");
            setAmount("");
            setTimeout(refreshWallet, 3000);
          },
        });
        rzp.open();
      }
    } catch (e) {
      // PAYMENTS_DISABLED (gateway off / keys unset) comes back as a 409 here.
      if (e instanceof ApiError && e.code === "PAYMENTS_DISABLED") {
        setW((prev) => (prev ? { ...prev, paymentsEnabled: false } : prev));
        setNotice("");
      } else {
        setErr(errorMessage(e));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-2xl px-4 py-10">
      <h1 className="text-2xl font-semibold">Lead wallet</h1>

      {notice && (
        <div className="mt-4">
          <Alert tone="info">{notice}</Alert>
        </div>
      )}

      <Card className="mt-5">
        <p className="text-sm text-fg-muted">Balance</p>
        <p className="text-3xl font-semibold">{formatMinor(w.balanceMinor, country)}</p>
      </Card>

      {w.paymentsEnabled && (
        <Card className="mt-4">
          <h2 className="font-semibold">Top up</h2>
          <p className="mt-1 text-sm text-fg-muted">
            Minimum {formatMinor(w.minTopupMinor, country)}. You&apos;re credited the amount you top up; {country === "IN" ? "GST is added on top" : "no extra tax is added"}.
          </p>
          <div className="mt-3 flex items-end gap-2">
            <div className="flex-1">
              <label htmlFor="topup-amount" className="mb-1 block text-sm font-medium">
                Amount ({w.currency})
              </label>
              <Input
                id="topup-amount"
                type="number"
                inputMode="decimal"
                min={0}
                step="1"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder={String(w.minTopupMinor / 100)}
              />
            </div>
            <Button onClick={startTopup} loading={busy} disabled={!valid || busy}>
              Top up
            </Button>
          </div>
          {preview && (
            <dl className="mt-3 space-y-1 text-sm">
              <div className="flex justify-between"><dt className="text-fg-muted">Credits</dt><dd>{formatMinor(preview.amountMinor, country)}</dd></div>
              <div className="flex justify-between">
                <dt className="text-fg-muted">GST{w.gstRateBps ? ` (${(w.gstRateBps / 100).toFixed(w.gstRateBps % 100 ? 2 : 0)}%)` : ""}</dt>
                <dd>{formatMinor(preview.gstMinor, country)}</dd>
              </div>
              <div className="flex justify-between border-t border-line pt-1 font-medium"><dt>You pay</dt><dd>{formatMinor(preview.totalMinor, country)}</dd></div>
            </dl>
          )}
        </Card>
      )}

      {w.paymentsEnabled && invoices.length > 0 && (
        <>
          <h2 className="mb-3 mt-8 text-lg font-semibold">Invoices</h2>
          {gstNumber && <p className="mb-2 text-xs text-fg-muted">GSTIN: {gstNumber}</p>}
          <Card className="overflow-x-auto p-0">
            <table className="w-full text-sm">
              <thead className="border-b border-line text-left text-fg-muted">
                <tr>
                  <th className="px-4 py-2 font-medium">Invoice</th>
                  <th className="px-4 py-2 font-medium">Date</th>
                  <th className="px-4 py-2 text-right font-medium">Credits</th>
                  <th className="px-4 py-2 text-right font-medium">GST</th>
                  <th className="px-4 py-2 text-right font-medium">Total</th>
                </tr>
              </thead>
              <tbody>
                {invoices.map((inv) => (
                  <tr key={inv.id} className="border-b border-line/60">
                    <td className="px-4 py-2 font-mono text-xs">{inv.invoiceNumber ?? "—"}</td>
                    <td className="px-4 py-2 text-fg-muted">{inv.paidAt ? new Date(inv.paidAt).toLocaleDateString() : "—"}</td>
                    <td className="px-4 py-2 text-right">{formatMinor(inv.amountMinor, country)}</td>
                    <td className="px-4 py-2 text-right">{formatMinor(inv.gstMinor, country)}</td>
                    <td className="px-4 py-2 text-right font-medium">{formatMinor(inv.totalMinor, country)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </>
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
