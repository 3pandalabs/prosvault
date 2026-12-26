"use client";

// B3: public booking panel on a pro profile. Shows the pro's open slots (computed
// server-side in their timezone) and books one. No-custody: the customer pays the
// pro directly later; this only reserves the slot.
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock } from "lucide-react";
import { api, type CategoryRef, type Country, errorMessage, type PublicAvailability } from "@/lib/api";
import { formatMinor } from "@/lib/format";
import { useAuth } from "@/lib/session";
import { Alert, Button, Card, Field, Input, Spinner, Textarea } from "@/components/ui";

export function BookProPanel({ proId, categories }: { proId: string; country: Country; categories: CategoryRef[] }) {
  const { me } = useAuth();
  const router = useRouter();
  const [data, setData] = useState<PublicAvailability | null>(null);
  const [categoryId, setCategoryId] = useState(categories[0]?.id ?? "");
  const [picked, setPicked] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    api.proAvailability(proId).then(setData).catch(() => setData({ enabled: false }));
  }, [proId]);

  useEffect(() => {
    if (me) {
      setName((n) => n || me.user.displayName);
      setPhone((p) => p || me.user.phone);
    }
  }, [me]);

  // Group slot ISO strings by their local (pro-timezone) date.
  const groups = useMemo(() => {
    if (!data || !data.enabled) return [];
    const tz = data.tz;
    const dayFmt = new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short", month: "short", day: "numeric" });
    const timeFmt = new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" });
    const map = new Map<string, { iso: string; time: string }[]>();
    for (const iso of data.slots) {
      const d = new Date(iso);
      const day = dayFmt.format(d);
      const list = map.get(day) ?? [];
      list.push({ iso, time: timeFmt.format(d) });
      map.set(day, list);
    }
    return [...map.entries()].map(([day, times]) => ({ day, times }));
  }, [data]);

  if (!data) return null;
  if (!data.enabled) return null;

  async function book() {
    if (!me) {
      router.push(`/login?next=/pros/${proId}`);
      return;
    }
    if (!picked) return;
    if (!name.trim() || phone.replace(/\D/g, "").length < 7) return setErr("Add your name and a contact number.");
    setBusy(true);
    setErr("");
    try {
      await api.book(proId, { categoryId, startAt: picked, note: note || undefined, contactName: name.trim(), contactPhone: phone.trim() });
      setDone(true);
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mt-8">
      <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold">
        <CalendarClock className="h-5 w-5 text-accent-strong" /> Book a time
      </h2>
      <Card>
        {done ? (
          <Alert tone="success">
            Booking requested! You&apos;ll hear back once {`it's`} confirmed — track it under{" "}
            <a href="/dashboard/bookings" className="font-medium underline">your bookings</a>.
          </Alert>
        ) : (
          <>
            <p className="text-sm text-fg-muted">
              {data.priceMinor != null ? <>From <strong>{formatMinor(data.priceMinor, data.country)}</strong> · </> : null}
              {data.slotMinutes}-minute slots. You pay the pro directly — ProsVault never holds the money.
            </p>
            {data.note && <p className="mt-2 rounded-lg bg-bg-subtle p-3 text-sm">{data.note}</p>}

            {categories.length > 1 && (
              <Field label="Service" htmlFor="bk-cat">
                <select
                  id="bk-cat"
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="w-full rounded-lg border border-line bg-card px-3 py-2.5 text-sm"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </Field>
            )}

            {groups.length === 0 ? (
              <p className="mt-3 text-sm text-fg-muted">No open slots right now — check back soon.</p>
            ) : (
              <div className="mt-3 max-h-72 space-y-3 overflow-y-auto">
                {groups.map((g) => (
                  <div key={g.day}>
                    <div className="mb-1 text-xs font-medium uppercase tracking-wide text-fg-muted">{g.day}</div>
                    <div className="flex flex-wrap gap-2">
                      {g.times.map((t) => (
                        <button
                          type="button"
                          key={t.iso}
                          onClick={() => setPicked(t.iso)}
                          className={`rounded-lg border px-3 py-1.5 text-sm ${picked === t.iso ? "border-accent bg-accent text-accent-fg" : "border-line hover:border-accent"}`}
                        >
                          {t.time}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {picked && (
              <div className="mt-4 border-t border-line pt-4">
                {err && <div className="mb-3"><Alert>{err}</Alert></div>}
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Your name" htmlFor="bk-name">
                    <Input id="bk-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} />
                  </Field>
                  <Field label="Contact number" htmlFor="bk-phone">
                    <Input id="bk-phone" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={20} />
                  </Field>
                </div>
                <Field label="Anything the pro should know? (optional)" htmlFor="bk-note">
                  <Textarea id="bk-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} />
                </Field>
                <Button loading={busy} onClick={book}>
                  Request this slot
                </Button>
              </div>
            )}
          </>
        )}
      </Card>
    </section>
  );
}
