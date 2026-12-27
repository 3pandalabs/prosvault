"use client";

// B2 Instant Match: a pro pre-sets a price + message so ProsVault auto-sends a
// quote the instant a matching lead comes in. Unlock stays free (A2); the pro is
// only charged if the customer replies, and only while payments are on.
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Zap } from "lucide-react";
import { api, errorMessage, type ProOwn } from "@/lib/api";
import { useAuth } from "@/lib/session";
import { Alert, Button, Card, Field, Input, Spinner, Textarea } from "@/components/ui";

export default function AutoQuotePage() {
  const { me, loading } = useAuth();
  const router = useRouter();
  const [pro, setPro] = useState<ProOwn | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [priceMin, setPriceMin] = useState("");
  const [priceMax, setPriceMax] = useState("");
  const [message, setMessage] = useState("");
  const [categoryIds, setCategoryIds] = useState<string[]>([]);
  const [err, setErr] = useState("");
  const [ok, setOk] = useState("");
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!loading && !me) router.replace("/login?next=/dashboard/auto-quote");
    if (!loading && me && !me.pro) router.replace("/pro/onboard");
  }, [loading, me, router]);

  const load = useCallback(async () => {
    try {
      const [{ pro }, { rule }] = await Promise.all([api.myPro(), api.getAutoQuote()]);
      setPro(pro);
      if (rule) {
        setEnabled(rule.enabled);
        setPriceMin(String(rule.priceMinMinor / 100));
        setPriceMax(rule.priceMaxMinor != null ? String(rule.priceMaxMinor / 100) : "");
        setMessage(rule.message);
        setCategoryIds(rule.categoryIds);
      }
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setReady(true);
    }
  }, []);

  useEffect(() => {
    if (me?.pro) load();
  }, [me, load]);

  if (loading || !me || !ready) return <Spinner />;
  if (!pro) return <main className="mx-auto max-w-2xl px-4 py-12"><Alert>{err || "Couldn't load your pro profile."}</Alert></main>;

  const sym = pro.country === "US" ? "$" : "₹";

  function toggleCat(id: string) {
    setCategoryIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    setOk("");
    const min = Math.round(Number(priceMin) * 100);
    if (!priceMin || Number.isNaN(min) || min < 0) return setErr("Enter a starting price.");
    const max = priceMax ? Math.round(Number(priceMax) * 100) : null;
    if (max !== null && (Number.isNaN(max) || max < min)) return setErr("The maximum can't be below the starting price.");
    setBusy(true);
    try {
      await api.saveAutoQuote({ enabled, priceMinMinor: min, priceMaxMinor: max, message: message || undefined, categoryIds });
      setOk(enabled ? "Auto-quote is on. New matching leads get an instant quote." : "Saved. Auto-quote is turned off.");
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function turnOff() {
    setBusy(true);
    setErr("");
    setOk("");
    try {
      await api.deleteAutoQuote();
      setEnabled(false);
      setPriceMin("");
      setPriceMax("");
      setMessage("");
      setCategoryIds([]);
      setOk("Auto-quote removed.");
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-2xl px-4 py-10">
      <div className="flex items-center gap-2">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent text-accent-fg">
          <Zap className="h-4 w-4" />
        </span>
        <h1 className="text-2xl font-semibold">Auto-quote</h1>
      </div>
      <p className="mt-2 text-sm text-fg-muted">
        Respond instantly. When a new lead matches, ProsVault sends this quote on your behalf — so you never miss a fast-moving customer.
        {me.paymentsEnabled ? "Unlocking stays free; you're only charged if the customer replies." : "It's free."}
      </p>

      <Card className="mt-6">
        <form onSubmit={save}>
          {err && <div className="mb-4"><Alert>{err}</Alert></div>}
          {ok && <div className="mb-4"><Alert tone="success">{ok}</Alert></div>}

          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
            <span className="font-medium">Send an instant quote on matching leads</span>
          </label>

          <div className="mt-4 grid grid-cols-2 gap-3">
            <Field label={`Starting price (${sym})`} htmlFor="pmin">
              <Input id="pmin" inputMode="decimal" value={priceMin} onChange={(e) => setPriceMin(e.target.value)} placeholder="e.g. 500" />
            </Field>
            <Field label={`Up to (${sym}, optional)`} htmlFor="pmax">
              <Input id="pmax" inputMode="decimal" value={priceMax} onChange={(e) => setPriceMax(e.target.value)} placeholder="e.g. 800" />
            </Field>
          </div>

          <Field label="Message" htmlFor="msg" hint="Sent with every auto-quote. Introduce yourself and what's included.">
            <Textarea id="msg" rows={3} value={message} onChange={(e) => setMessage(e.target.value)} maxLength={2000} placeholder="Hi! We can help with this — here's our typical quote." />
          </Field>

          {pro.categories.length > 1 && (
            <div className="mt-2">
              <p className="text-sm font-medium">Which services?</p>
              <p className="mb-2 text-xs text-fg-muted">Leave all unchecked to auto-quote every service you offer.</p>
              <div className="flex flex-wrap gap-2">
                {pro.categories.map((c) => {
                  const on = categoryIds.includes(c.id);
                  return (
                    <button
                      type="button"
                      key={c.id}
                      onClick={() => toggleCat(c.id)}
                      className={`rounded-full border px-3 py-1 text-sm ${on ? "border-accent bg-accent text-accent-fg" : "border-line text-fg-muted hover:border-accent"}`}
                    >
                      {c.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="mt-6 flex items-center gap-2">
            <Button type="submit" loading={busy}>Save</Button>
            <Button type="button" variant="ghost" loading={busy} onClick={turnOff}>
              Remove auto-quote
            </Button>
          </div>
        </form>
      </Card>
    </main>
  );
}
