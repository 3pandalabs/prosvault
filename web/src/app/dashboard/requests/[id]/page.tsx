"use client";

import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { BadgeCheck, MessageCircle } from "lucide-react";
import { api, errorMessage, type QuoteOnRequest, type ServiceRequest } from "@/lib/api";
import { budgetLabel, formatMinor } from "@/lib/format";
import { useAuth } from "@/lib/session";
import { Chat } from "@/components/Chat";
import { SafetyActions } from "@/components/SafetyActions";
import { PayNote } from "@/components/PayNote";
import { Alert, Badge, Button, Card, Field, Select, Spinner, Stars, Textarea } from "@/components/ui";

export default function RequestDetailPage() {
  const id = String(useParams().id);
  const router = useRouter();
  const { me, loading } = useAuth();
  const [data, setData] = useState<{ request: ServiceRequest; quotes: QuoteOnRequest[] } | null>(null);
  const [err, setErr] = useState("");
  const [working, setWorking] = useState(false);

  // review form
  const [stars, setStars] = useState(5);
  const [comment, setComment] = useState("");
  const [reviewed, setReviewed] = useState(false);

  // open chat with a specific quoting pro
  const [chatWith, setChatWith] = useState<{ proId: string; name: string } | null>(null);

  useEffect(() => {
    if (!loading && !me) router.replace(`/login?next=/dashboard/requests/${id}`);
  }, [loading, me, router, id]);

  const load = useCallback(() => {
    api
      .getRequest(id)
      .then(setData)
      .catch((e) => setErr(errorMessage(e)));
  }, [id]);

  useEffect(() => {
    if (me) load();
  }, [me, load]);

  async function act(fn: () => Promise<unknown>) {
    setErr("");
    setWorking(true);
    try {
      await fn();
      load();
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setWorking(false);
    }
  }

  if (loading || !me) return <Spinner />;
  if (err && !data) return <main className="mx-auto max-w-2xl px-4 py-12"><Alert>{err}</Alert></main>;
  if (!data) return <Spinner />;

  const { request: r, quotes } = data;
  const country = r.country;
  const hired = quotes.find((q) => q.status === "accepted");

  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold">{r.title}</h1>
            <Badge tone={r.status === "open" ? "accent" : r.status === "matched" ? "green" : "neutral"}>{r.status}</Badge>
          </div>
          <p className="mt-1 text-sm text-fg-muted">
            {r.city}
            {r.area ? ` · ${r.area}` : ""} · {r.timing.replace("_", " ")}
            {budgetLabel(r.budgetMinMinor, r.budgetMaxMinor, country) ? ` · ${budgetLabel(r.budgetMinMinor, r.budgetMaxMinor, country)}` : ""}
          </p>
        </div>
        {(r.status === "open" || r.status === "matched") && (
          <Button variant="outline" size="sm" loading={working} onClick={() => act(() => api.closeRequest(r.id))}>
            Close job
          </Button>
        )}
      </div>

      {r.description && <Card className="mt-4"><p className="whitespace-pre-wrap text-sm">{r.description}</p></Card>}

      {err && <div className="mt-4"><Alert>{err}</Alert></div>}

      <h2 className="mb-1 mt-8 text-lg font-semibold">Quotes ({quotes.length})</h2>
      {r.leadCount != null && (
        <p className="mb-3 text-sm text-fg-muted">
          {r.leadCount} {r.leadCount === 1 ? "pro" : "pros"} got this job · {quotes.length} quoted
        </p>
      )}
      {quotes.length === 0 ? (
        <Card className="text-center text-fg-muted">No quotes yet. Pros are being notified — check back soon.</Card>
      ) : (
        <div className="space-y-3">
          {quotes.map((q) => (
            <Card key={q.id}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-medium">{q.businessName}</span>
                    {q.proVerified && <Badge tone="green"><BadgeCheck className="h-3.5 w-3.5" /> ID verified</Badge>}
                    {q.status !== "sent" && <Badge tone={q.status === "accepted" ? "green" : "neutral"}>{q.status}</Badge>}
                  </div>
                  <div className="mt-1"><Stars value={q.rating.avg} count={q.rating.count} /></div>
                </div>
                <div className="text-right">
                  <div className="text-lg font-semibold">
                    {q.priceMaxMinor != null && q.priceMaxMinor !== q.priceMinMinor
                      ? budgetLabel(q.priceMinMinor, q.priceMaxMinor, country)
                      : formatMinor(q.priceMinMinor, country)}
                  </div>
                </div>
              </div>
              {q.lineItems && q.lineItems.length > 0 && (
                <ul className="mt-2 space-y-0.5 border-t border-line pt-2 text-sm text-fg-muted">
                  {q.lineItems.map((li, i) => (
                    <li key={i} className="flex justify-between gap-4">
                      <span>{li.label}</span>
                      <span className="tabular-nums">{formatMinor(li.amountMinor, country)}</span>
                    </li>
                  ))}
                </ul>
              )}
              {q.message && <p className="mt-2 text-sm">{q.message}</p>}
              <div className="mt-3 flex flex-wrap gap-2">
                {q.status === "sent" && r.status !== "closed" && (
                  <>
                    <Button size="sm" loading={working} onClick={() => act(() => api.acceptQuote(q.id))}>
                      Accept & hire
                    </Button>
                    <Button size="sm" variant="outline" loading={working} onClick={() => act(() => api.declineQuote(q.id))}>
                      Decline
                    </Button>
                  </>
                )}
                <Button size="sm" variant="ghost" onClick={() => setChatWith({ proId: q.proId, name: q.businessName })}>
                  <MessageCircle className="h-4 w-4" /> Message
                </Button>
                <span className="ml-auto self-center">
                  <SafetyActions report={{ targetType: "pro", targetId: q.proId }} block={{ proId: q.proId }} onBlocked={load} />
                </span>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Review after hiring */}
      {hired && (
        <section className="mt-8">
          <h2 className="mb-3 text-lg font-semibold">Hired {hired.businessName}</h2>
          <PayNote className="mb-4" />
          {reviewed || r.hasReview ? (
            <Alert tone="success">Thanks for your review!</Alert>
          ) : (
            <Card>
              <p className="mb-3 text-sm text-fg-muted">Job done? Leave a review — it only takes a moment and helps other customers hire with confidence.</p>
              <Field label="Rating" htmlFor="stars">
                <Select id="stars" value={String(stars)} onChange={(e) => setStars(Number(e.target.value))}>
                  {[5, 4, 3, 2, 1].map((n) => (
                    <option key={n} value={n}>
                      {"★".repeat(n)} ({n})
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Comment (optional)" htmlFor="comment">
                <Textarea id="comment" rows={3} value={comment} onChange={(e) => setComment(e.target.value)} maxLength={2000} />
              </Field>
              <Button
                loading={working}
                onClick={() =>
                  act(async () => {
                    await api.leaveReview(r.id, { stars, comment: comment || undefined });
                    setReviewed(true);
                  })
                }
              >
                Submit review
              </Button>
            </Card>
          )}
        </section>
      )}

      {chatWith && (
        <Chat requestId={r.id} proId={chatWith.proId} title={chatWith.name} onClose={() => setChatWith(null)} />
      )}
    </main>
  );
}
