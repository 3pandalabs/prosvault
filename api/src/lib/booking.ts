// B3 scheduling math. Availability windows are weekday + minutes-from-midnight in
// the PRO's timezone; bookings are absolute UTC instants. These helpers convert
// between the two, generate the open slots a customer can pick, and re-validate a
// chosen slot server-side. Pure (no DB/env) so they're unit-testable.

export interface Window {
  weekday: number; // 0=Sun..6=Sat (pro-local)
  startMinute: number; // minutes from local midnight
  endMinute: number;
}

const MAX_SLOTS = 200;

// Offset (local - UTC) of `tz` at instant `at`, in ms.
function tzOffsetMs(at: Date, tz: string): number {
  const dtf = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
  const p = Object.fromEntries(dtf.formatToParts(at).map((x) => [x.type, x.value]));
  // hour can come back as "24" at midnight in some engines — normalise to 0.
  const hour = Number(p.hour) % 24;
  const asUTC = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), hour, Number(p.minute), Number(p.second));
  return asUTC - at.getTime();
}

// Absolute instant for a pro-local wall time (Y-M-D, minutes-from-midnight) in tz.
// One offset correction resolves all but the rare DST-transition minute.
export function zonedWallToUtc(year: number, month: number, day: number, minute: number, tz: string): Date {
  const hh = Math.floor(minute / 60);
  const mm = minute % 60;
  const guess = Date.UTC(year, month - 1, day, hh, mm);
  const off = tzOffsetMs(new Date(guess), tz);
  return new Date(guess - off);
}

// Pro-local calendar fields of an absolute instant.
export function localParts(at: Date, tz: string): { year: number; month: number; day: number; weekday: number; minute: number } {
  const dtf = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const p = Object.fromEntries(dtf.formatToParts(at).map((x) => [x.type, x.value]));
  const year = Number(p.year);
  const month = Number(p.month);
  const day = Number(p.day);
  const hour = Number(p.hour) % 24;
  const minute = hour * 60 + Number(p.minute);
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return { year, month, day, weekday, minute };
}

export interface BusyInterval {
  start: Date;
  end: Date;
}

function overlapsBusy(start: Date, end: Date, busy: BusyInterval[]): boolean {
  return busy.some((b) => start < b.end && end > b.start);
}

export interface SlotRules {
  slotMinutes: number;
  leadTimeHours: number;
  horizonDays: number;
}

// Generate the bookable slot start instants (ISO) for a pro: every slot-length step
// inside each weekly window, from now+leadTime to now+horizon, minus busy intervals.
export function generateOpenSlots(rules: SlotRules, windows: Window[], busy: BusyInterval[], tz: string, now: Date): string[] {
  const slots: string[] = [];
  if (!windows.length) return slots;
  const from = now.getTime() + rules.leadTimeHours * 3_600_000;
  const to = now.getTime() + rules.horizonDays * 86_400_000;
  const base = localParts(now, tz);
  for (let d = 0; d <= rules.horizonDays + 1; d++) {
    const dt = new Date(Date.UTC(base.year, base.month - 1, base.day));
    dt.setUTCDate(dt.getUTCDate() + d);
    const [Y, M, D, wd] = [dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate(), dt.getUTCDay()];
    for (const w of windows) {
      if (w.weekday !== wd) continue;
      for (let m = w.startMinute; m + rules.slotMinutes <= w.endMinute; m += rules.slotMinutes) {
        const start = zonedWallToUtc(Y, M, D, m, tz);
        const end = new Date(start.getTime() + rules.slotMinutes * 60_000);
        if (start.getTime() < from || start.getTime() >= to) continue;
        if (overlapsBusy(start, end, busy)) continue;
        slots.push(start.toISOString());
        if (slots.length >= MAX_SLOTS) return slots;
      }
    }
  }
  return slots;
}

// Re-validate a customer-chosen slot (authoritative; the client only picks from
// generateOpenSlots). Returns null if OK, else a short reason code.
export function validateSlot(start: Date, rules: SlotRules, windows: Window[], tz: string, now: Date): string | null {
  if (Number.isNaN(start.getTime())) return "invalid_slot";
  const from = now.getTime() + rules.leadTimeHours * 3_600_000;
  const to = now.getTime() + rules.horizonDays * 86_400_000;
  if (start.getTime() < from) return "slot_too_soon";
  if (start.getTime() >= to) return "slot_too_far";
  const lp = localParts(start, tz);
  const end = lp.minute + rules.slotMinutes;
  const fits = windows.some((w) => w.weekday === lp.weekday && w.startMinute <= lp.minute && end <= w.endMinute);
  return fits ? null : "slot_unavailable";
}
