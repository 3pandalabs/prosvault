"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { MessageCircle, Phone, User as UserIcon } from "lucide-react";
import { api, errorMessage, type Lead, type MyLeads } from "@/lib/api";
import { budgetLabel, formatMinor } from "@/lib/format";
import { useAuth } from "@/lib/session";
import { Chat } from "@/components/Chat";
import { Alert, Badge, Button, Card, Field, Input, Spinner, Textarea } from "@/components/ui";

export default function LeadsPage() {
  const { me, loading } = useAuth();
  const router = useRouter();
  const [data, setData] = useState<MyLeads | null>(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    if (!loading && !me) router.replace("/login?next=/dashboard/leads");
    if (!loading && me && !me.pro) router.replace("/pro/onboard");
  }, [loading, me, router]);

  const load = useCallback(() => {
    api.myLeads().then(setData).catch((e) => setErr(errorMessage(e)));
  }, []);

  useEffect(() => {
    if (me?.pro) load();
  }, [me, load]);

  if (loading || !me) return <Spinner />;
  if (err && !data) return <main className="mx-auto max-w-2xl px-4 py-12"><Alert>{err}</Alert></main>;
  if (!data) return <Spinner />;

  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">Your leads</h1>
        <div className="text-sm text-fg-muted">
          {data.paymentsEnabled ? (
            <Link href="/wallet" className="hover:text-fg">
              Wallet: {formatMinor(data.walletBalanceMinor, me.user.country)}
            </Link>
          ) : (
            <Badge tone="green">Leads are free right now</Badge>
          )}
        </div>
      </div>

      {data.leads.length === 0 ? (
        <Card className="mt-6 text-center text-fg-muted">
          No leads yet. Make sure your profile&apos;s categories and city are set so you get matched — edit them in{" "}
          <Link href="/pro/onboard" className="font-medium text-accent-strong hover:underline">
            your pro profile
          </Link>
          .
        </Card>
      ) : (
        <div className="mt-6 space-y-4">
          {data.leads.map((lead) => (
            <LeadCard key={lead.id} lead={lead} paymentsEnabled={data.paymentsEnabled} onChange={load} />
          ))}
        </div>
      )}
    </main>
  );
}

function LeadCard({ lead, paymentsEnabled, onChange }: { lead: Lead; paymentsEnabled: boolean; onChange: () => void }) {
  const r = lead.request;
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [contact, setContact] = useState(r.contact);
  const [quoted, setQuoted] = useState(false);

  // quote form
  const [priceMin, setPriceMin] = useState("");
  const [priceMax, setPriceMax] = useState("");
  const [message, setMessage] = useState("");
  const [chatOpen, setChatOpen] = useState(false);

  const unlocked = lead.status === "unlocked" || !!contact;

  async function unlock() {
    setErr("");
    setBusy(true);
    try {
      const res = await api.unlockLead(lead.id);
      setContact(res.contact);
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function pass() {
    setBusy(true);
    try {
      await api.passLead(lead.id);
      onChange();
    } catch (e) {
      setErr(errorMessage(e));
      setBusy(false);
    }
  }

  async function sendQuote(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    const min = Math.round(Number(priceMin) * 100);
    if (!priceMin || Number.isNaN(min)) return setErr("Enter a price.");
    const max = priceMax ? Math.round(Number(priceMax) * 100) : undefined;
    setBusy(true);
    try {
      await api.sendQuote(r.id, { priceMinMinor: min, priceMaxMinor: max, message: message || undefined });
      setQuoted(true);
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <span className="font-medium">{r.title}</span>
            <Badge tone="accent">{r.category.name}</Badge>
            {lead.status === "passed" && <Badge>passed</Badge>}
          </div>
          <p className="mt-1 text-sm text-fg-muted">
            {r.city}
            {r.area ? ` · ${r.area}` : ""} · {r.timing.replace("_", " ")}
            {budgetLabel(r.budgetMinMinor, r.budgetMaxMinor, r.country) ? ` · ${budgetLabel(r.budgetMinMinor, r.budgetMaxMinor, r.country)}` : ""}
          </p>
        </div>
        <span className="text-xs text-fg-muted">{new Date(r.createdAt).toLocaleDateString()}</span>
      </div>

      {r.description && <p className="mt-2 line-clamp-3 text-sm text-fg-muted">{r.description}</p>}

      {err && <div className="mt-3"><Alert>{err}</Alert></div>}

      {!unlocked ? (
        <div className="mt-3 flex items-center gap-2">
          {lead.status === "available" && (
            <>
              <Button size="sm" loading={busy} onClick={unlock}>
                Unlock {paymentsEnabled ? `· ${formatMinor(lead.priceToUnlockMinor, r.country)}` : "· Free"}
              </Button>
              <Button size="sm" variant="ghost" loading={busy} onClick={pass}>
                Pass
              </Button>
            </>
          )}
        </div>
      ) : (
        <div className="mt-3 rounded-lg bg-bg-subtle p-3">
          {contact && (
            <p className="flex flex-wrap items-center gap-4 text-sm">
              <span className="flex items-center gap-1 font-medium">
                <UserIcon className="h-4 w-4" /> {contact.name}
              </span>
              <a href={`tel:${contact.phone}`} className="flex items-center gap-1 text-accent-strong hover:underline">
                <Phone className="h-4 w-4" /> {contact.phone}
              </a>
              <button type="button" onClick={() => setChatOpen(true)} className="flex items-center gap-1 text-accent-strong hover:underline">
                <MessageCircle className="h-4 w-4" /> Message
              </button>
            </p>
          )}
          {quoted ? (
            <Alert tone="success">Quote sent. The customer will see it on their job.</Alert>
          ) : r.status !== "open" ? (
            <p className="text-sm text-fg-muted">This job is no longer taking quotes.</p>
          ) : (
            <form onSubmit={sendQuote} className="mt-3">
              <div className="grid grid-cols-2 gap-3">
                <Field label={`Price (${r.country === "US" ? "$" : "₹"})`} htmlFor={`pmin-${lead.id}`}>
                  <Input id={`pmin-${lead.id}`} inputMode="decimal" value={priceMin} onChange={(e) => setPriceMin(e.target.value)} required />
                </Field>
                <Field label="Max (optional)" htmlFor={`pmax-${lead.id}`}>
                  <Input id={`pmax-${lead.id}`} inputMode="decimal" value={priceMax} onChange={(e) => setPriceMax(e.target.value)} />
                </Field>
              </div>
              <Field label="Message" htmlFor={`msg-${lead.id}`}>
                <Textarea id={`msg-${lead.id}`} rows={2} value={message} onChange={(e) => setMessage(e.target.value)} maxLength={2000} placeholder="Introduce yourself and what's included." />
              </Field>
              <Button size="sm" type="submit" loading={busy}>
                Send quote
              </Button>
            </form>
          )}
        </div>
      )}
      {chatOpen && (
        <Chat requestId={r.id} title={contact?.name ?? "Customer"} onClose={() => setChatOpen(false)} />
      )}
    </Card>
  );
}
