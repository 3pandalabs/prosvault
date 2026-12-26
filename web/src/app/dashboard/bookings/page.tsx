"use client";

// B3: bookings dashboard. Customers see their bookings (with how to pay the pro
// directly once confirmed); pros see incoming requests to confirm/decline/complete.
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, Phone } from "lucide-react";
import { api, type CustomerBooking, errorMessage, type ProBooking } from "@/lib/api";
import { formatMinor } from "@/lib/format";
import { useAuth } from "@/lib/session";
import { Alert, Badge, Button, Card, Spinner } from "@/components/ui";

const STATUS_TONE: Record<string, "neutral" | "accent" | "green" | "amber"> = {
  requested: "accent",
  confirmed: "green",
  completed: "neutral",
  declined: "amber",
  cancelled: "neutral",
};

function whenText(startAt: string, endAt: string) {
  const s = new Date(startAt);
  const e = new Date(endAt);
  const d = s.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
  const t = (x: Date) => x.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  return `${d}, ${t(s)}–${t(e)}`;
}

export default function BookingsPage() {
  const { me, loading } = useAuth();
  const router = useRouter();
  const [mine, setMine] = useState<CustomerBooking[] | null>(null);
  const [incoming, setIncoming] = useState<ProBooking[] | null>(null);
  const [err, setErr] = useState("");
  const [busyId, setBusyId] = useState("");

  useEffect(() => {
    if (!loading && !me) router.replace("/login?next=/dashboard/bookings");
  }, [loading, me, router]);

  const load = useCallback(async () => {
    try {
      const m = await api.myBookings();
      setMine(m.bookings);
      if (me?.pro) {
        const inc = await api.incomingBookings();
        setIncoming(inc.bookings);
      }
    } catch (e) {
      setErr(errorMessage(e));
    }
  }, [me]);

  useEffect(() => {
    if (me) load();
  }, [me, load]);

  if (loading || !me || mine === null) return <Spinner />;

  async function act(id: string, action: "confirm" | "decline" | "complete" | "cancel") {
    setBusyId(id);
    setErr("");
    try {
      await api.bookingAction(id, action);
      await load();
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setBusyId("");
    }
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <h1 className="flex items-center gap-2 text-2xl font-semibold">
        <CalendarClock className="h-6 w-6 text-accent-strong" /> Bookings
      </h1>
      {err && <div className="mt-4"><Alert>{err}</Alert></div>}

      {me.pro && (
        <section className="mt-6">
          <h2 className="mb-3 text-lg font-semibold">Incoming</h2>
          {incoming === null ? (
            <Spinner />
          ) : incoming.length === 0 ? (
            <Card className="text-center text-fg-muted">No booking requests yet.</Card>
          ) : (
            <div className="space-y-3">
              {incoming.map((b) => (
                <Card key={b.id}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-medium">{b.categoryName}</span>
                        <Badge tone={STATUS_TONE[b.status]}>{b.status}</Badge>
                      </div>
                      <p className="mt-1 text-sm text-fg-muted">{whenText(b.startAt, b.endAt)}</p>
                      <p className="mt-1 text-sm">
                        {b.customerName} ·{" "}
                        <a href={`tel:${b.contact.phone}`} className="inline-flex items-center gap-1 text-accent-strong hover:underline">
                          <Phone className="h-3.5 w-3.5" /> {b.contact.phone}
                        </a>
                      </p>
                      {b.note && <p className="mt-1 text-sm text-fg-muted">“{b.note}”</p>}
                      {b.priceMinor != null && <p className="mt-1 text-sm">{formatMinor(b.priceMinor, b.country)}</p>}
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {b.status === "requested" && (
                      <>
                        <Button size="sm" loading={busyId === b.id} onClick={() => act(b.id, "confirm")}>Confirm</Button>
                        <Button size="sm" variant="ghost" loading={busyId === b.id} onClick={() => act(b.id, "decline")}>Decline</Button>
                      </>
                    )}
                    {b.status === "confirmed" && (
                      <>
                        <Button size="sm" loading={busyId === b.id} onClick={() => act(b.id, "complete")}>Mark completed</Button>
                        <Button size="sm" variant="ghost" loading={busyId === b.id} onClick={() => act(b.id, "cancel")}>Cancel</Button>
                      </>
                    )}
                  </div>
                </Card>
              ))}
            </div>
          )}
        </section>
      )}

      <section className="mt-8">
        <h2 className="mb-3 text-lg font-semibold">My bookings</h2>
        {mine.length === 0 ? (
          <Card className="text-center text-fg-muted">
            You haven&apos;t booked anyone yet. Find a pro and pick a time on their profile.
          </Card>
        ) : (
          <div className="space-y-3">
            {mine.map((b) => (
              <Card key={b.id}>
                <div className="flex items-center gap-2">
                  <span className="font-medium">{b.businessName}</span>
                  <Badge tone={STATUS_TONE[b.status]}>{b.status}</Badge>
                </div>
                <p className="mt-1 text-sm text-fg-muted">
                  {b.categoryName} · {whenText(b.startAt, b.endAt)}
                  {b.priceMinor != null ? ` · ${formatMinor(b.priceMinor, b.country)}` : ""}
                </p>
                {b.status === "confirmed" && b.payout && (
                  <div className="mt-2 rounded-lg bg-bg-subtle p-3 text-sm">
                    <p className="font-medium">Pay {b.businessName} directly</p>
                    {b.payment ? (
                      <p className="mt-1">
                        {b.payment.link ? (
                          <a href={b.payment.link} className="text-accent-strong hover:underline">{b.payment.text}</a>
                        ) : (
                          b.payment.text
                        )}
                      </p>
                    ) : (
                      <p className="mt-1 text-fg-muted">
                        {b.payout.rail === "upi" ? "UPI" : b.payout.rail}: <span className="font-medium">{b.payout.handle}</span>
                      </p>
                    )}
                    <p className="mt-1 text-xs text-fg-muted">ProsVault never handles this payment.</p>
                  </div>
                )}
                {(b.status === "requested" || b.status === "confirmed") && (
                  <div className="mt-3">
                    <Button size="sm" variant="ghost" loading={busyId === b.id} onClick={() => act(b.id, "cancel")}>Cancel booking</Button>
                  </div>
                )}
              </Card>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
