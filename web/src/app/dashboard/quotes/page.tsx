"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { MessageCircle } from "lucide-react";
import { api, errorMessage, type Quote } from "@/lib/api";
import { budgetLabel, formatMinor } from "@/lib/format";
import { useAuth } from "@/lib/session";
import { Chat } from "@/components/Chat";
import { Alert, Badge, Button, Card, Spinner } from "@/components/ui";

const TONE: Record<string, "neutral" | "accent" | "green" | "red"> = {
  sent: "accent",
  accepted: "green",
  declined: "red",
  withdrawn: "neutral",
};

export default function MyQuotesPage() {
  const { me, loading } = useAuth();
  const router = useRouter();
  const [quotes, setQuotes] = useState<Quote[] | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState("");
  const [chat, setChat] = useState<{ requestId: string; title: string } | null>(null);

  useEffect(() => {
    if (!loading && !me) router.replace("/login?next=/dashboard/quotes");
    if (!loading && me && !me.pro) router.replace("/pro/onboard");
  }, [loading, me, router]);

  const load = useCallback(() => {
    api.myQuotes().then((r) => setQuotes(r.quotes)).catch((e) => setErr(errorMessage(e)));
  }, []);

  useEffect(() => {
    if (me?.pro) load();
  }, [me, load]);

  if (loading || !me) return <Spinner />;
  if (quotes === null) return <Spinner />;

  const country = me.user.country;

  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <h1 className="text-2xl font-semibold">My quotes</h1>
      {err && <div className="mt-4"><Alert>{err}</Alert></div>}
      {quotes.length === 0 ? (
        <Card className="mt-6 text-center text-fg-muted">You haven&apos;t sent any quotes yet.</Card>
      ) : (
        <div className="mt-6 space-y-3">
          {quotes.map((q) => (
            <Card key={q.id} className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-medium">{q.requestTitle ?? "Job"}</span>
                  <Badge tone={TONE[q.status] ?? "neutral"}>{q.status}</Badge>
                </div>
                <p className="mt-1 text-sm text-fg-muted">
                  {q.priceMaxMinor != null && q.priceMaxMinor !== q.priceMinMinor
                    ? budgetLabel(q.priceMinMinor, q.priceMaxMinor, country)
                    : formatMinor(q.priceMinMinor, country)}
                  {q.lineItems && q.lineItems.length > 0 ? ` · ${q.lineItems.length} items` : ""}
                  {" · "}
                  {new Date(q.createdAt).toLocaleDateString()}
                </p>
              </div>
              <div className="flex gap-2">
                <Button size="sm" variant="ghost" onClick={() => setChat({ requestId: q.requestId, title: q.requestTitle ?? "Job" })}>
                  <MessageCircle className="h-4 w-4" /> Message
                </Button>
                {q.status === "sent" && (
                  <Button
                    size="sm"
                    variant="outline"
                    loading={busy === q.id}
                    onClick={async () => {
                      setBusy(q.id);
                      try {
                        await api.withdrawQuote(q.id);
                        load();
                      } catch (e) {
                        setErr(errorMessage(e));
                      } finally {
                        setBusy("");
                      }
                    }}
                  >
                    Withdraw
                  </Button>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}

      {chat && <Chat requestId={chat.requestId} title={chat.title} onClose={() => setChat(null)} />}
    </main>
  );
}
