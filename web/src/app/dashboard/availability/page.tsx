"use client";

// B3: a pro sets a weekly availability + booking settings so customers can book
// slots. No-custody — the customer pays the pro directly; ProsVault only schedules.
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { CalendarClock } from "lucide-react";
import { api, type AvailabilityWindow, errorMessage, type ProOwn } from "@/lib/api";
import { useAuth } from "@/lib/session";
import { Alert, Button, Card, Field, Input, Select, Spinner, Textarea } from "@/components/ui";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function toHHMM(min: number): string {
  return `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
}
function toMin(hhmm: string): number | null {
  const m = /^(\d{2}):(\d{2})$/.exec(hhmm);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

type DayRow = { on: boolean; start: string; end: string };

export default function AvailabilityPage() {
  const { me, loading } = useAuth();
  const router = useRouter();
  const [pro, setPro] = useState<ProOwn | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [slotMinutes, setSlotMinutes] = useState(60);
  const [price, setPrice] = useState("");
  const [leadTimeHours, setLeadTimeHours] = useState(2);
  const [horizonDays, setHorizonDays] = useState(14);
  const [note, setNote] = useState("");
  const [days, setDays] = useState<DayRow[]>(DAYS.map(() => ({ on: false, start: "09:00", end: "17:00" })));
  const [err, setErr] = useState("");
  const [ok, setOk] = useState("");
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!loading && !me) router.replace("/login?next=/dashboard/availability");
    if (!loading && me && !me.pro) router.replace("/pro/onboard");
  }, [loading, me, router]);

  const load = useCallback(async () => {
    try {
      const [{ pro }, { settings, windows }] = await Promise.all([api.myPro(), api.getAvailability()]);
      setPro(pro);
      if (settings) {
        setEnabled(settings.enabled);
        setSlotMinutes(settings.slotMinutes);
        setPrice(settings.priceMinor != null ? String(settings.priceMinor / 100) : "");
        setLeadTimeHours(settings.leadTimeHours);
        setHorizonDays(settings.horizonDays);
        setNote(settings.note);
      }
      if (windows.length) {
        setDays((rows) =>
          rows.map((r, wd) => {
            const w = windows.find((x) => x.weekday === wd);
            return w ? { on: true, start: toHHMM(w.startMinute), end: toHHMM(w.endMinute) } : r;
          }),
        );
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

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    setOk("");
    const windows: AvailabilityWindow[] = [];
    for (let wd = 0; wd < 7; wd++) {
      const d = days[wd];
      if (!d.on) continue;
      const s = toMin(d.start);
      const en = toMin(d.end);
      if (s == null || en == null || en <= s) return setErr(`${DAYS[wd]}: end time must be after start time.`);
      windows.push({ weekday: wd, startMinute: s, endMinute: en });
    }
    if (enabled && windows.length === 0) return setErr("Add at least one available day, or turn booking off.");
    const priceMinor = price ? Math.round(Number(price) * 100) : null;
    if (priceMinor != null && (Number.isNaN(priceMinor) || priceMinor < 0)) return setErr("Enter a valid price, or leave it blank for 'price on request'.");
    setBusy(true);
    try {
      await api.saveAvailability({ enabled, slotMinutes, priceMinor, leadTimeHours, horizonDays, note, windows });
      setOk(enabled ? "Saved. Customers can now book you." : "Saved. Booking is turned off.");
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
          <CalendarClock className="h-4 w-4" />
        </span>
        <h1 className="text-2xl font-semibold">Availability &amp; booking</h1>
      </div>
      <p className="mt-2 text-sm text-fg-muted">
        Let customers book a time directly. You confirm each request, and the customer pays you directly — ProsVault never holds the money.
      </p>

      <Card className="mt-6">
        <form onSubmit={save}>
          {err && <div className="mb-4"><Alert>{err}</Alert></div>}
          {ok && <div className="mb-4"><Alert tone="success">{ok}</Alert></div>}

          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
            <span className="font-medium">Accept bookings</span>
          </label>

          <div className="mt-4 grid grid-cols-2 gap-3">
            <Field label="Slot length" htmlFor="slot">
              <Select id="slot" value={String(slotMinutes)} onChange={(e) => setSlotMinutes(Number(e.target.value))}>
                {[30, 60, 90, 120, 180, 240].map((m) => (
                  <option key={m} value={m}>{m} min</option>
                ))}
              </Select>
            </Field>
            <Field label={`Price per slot (${sym}, optional)`} htmlFor="price">
              <Input id="price" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="on request" />
            </Field>
            <Field label="Min notice (hours)" htmlFor="lead">
              <Input id="lead" inputMode="numeric" value={String(leadTimeHours)} onChange={(e) => setLeadTimeHours(Math.max(0, Number(e.target.value) || 0))} />
            </Field>
            <Field label="Book up to (days ahead)" htmlFor="horizon">
              <Input id="horizon" inputMode="numeric" value={String(horizonDays)} onChange={(e) => setHorizonDays(Math.min(90, Math.max(1, Number(e.target.value) || 1)))} />
            </Field>
          </div>

          <p className="mt-5 text-sm font-medium">Weekly hours</p>
          <p className="mb-2 text-xs text-fg-muted">Times are in your timezone.</p>
          <div className="space-y-2">
            {days.map((d, wd) => (
              <div key={wd} className="flex items-center gap-3">
                <label className="flex w-32 items-center gap-2 text-sm">
                  <input type="checkbox" checked={d.on} onChange={(e) => setDays((rows) => rows.map((r, i) => (i === wd ? { ...r, on: e.target.checked } : r)))} />
                  {DAYS[wd]}
                </label>
                <input
                  type="time"
                  value={d.start}
                  disabled={!d.on}
                  onChange={(e) => setDays((rows) => rows.map((r, i) => (i === wd ? { ...r, start: e.target.value } : r)))}
                  className="rounded-lg border border-line bg-card px-2 py-1.5 text-sm disabled:opacity-40"
                />
                <span className="text-fg-muted">–</span>
                <input
                  type="time"
                  value={d.end}
                  disabled={!d.on}
                  onChange={(e) => setDays((rows) => rows.map((r, i) => (i === wd ? { ...r, end: e.target.value } : r)))}
                  className="rounded-lg border border-line bg-card px-2 py-1.5 text-sm disabled:opacity-40"
                />
              </div>
            ))}
          </div>

          <Field label="Note for customers (optional)" htmlFor="note">
            <Textarea id="note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} placeholder="e.g. I'll call to confirm the exact address." />
          </Field>

          <Button type="submit" loading={busy} className="mt-2">Save</Button>
        </form>
      </Card>
    </main>
  );
}
