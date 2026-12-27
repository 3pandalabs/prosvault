// Transactional notifications: EMAIL (live now over SMTP) + PUSH (Expo, for the
// mobile app once it ships a build). One helper per event.
//
// Every function here is FIRE-AND-FORGET: callers invoke it without awaiting in
// the request path, and it never throws back into that path. Each resolves the
// recipient's address/tokens in the background, skips the actor (we never notify
// someone about their own action), and fails soft (a send failure only logs).
//
// Email templates reuse actionMail (brand indigo button + copy-paste link).
// Push is a thin title/body/data triple carrying a `kind` + the relevant ids so
// the app can deep-link on tap. Links are absolute, built from WEB_ORIGIN.

import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "../db/index.js";
import { categories, conversations, proProfiles, serviceRequests, users } from "../db/schema.js";
import { env } from "../env.js";
import { actionMail, mailerConfigured, sendMail, type Mail } from "./mailer.js";
import { sendPush, tokensForUser, type PushMessage } from "./push.js";
import { formatMinor } from "./region.js";
import { sendSms, smsConfigured } from "./sms.js";

type Log = (msg: string) => void;

const TIMING_TEXT: Record<string, string> = {
  urgent: "Urgent (ASAP)",
  within_week: "Within a week",
  flexible: "Flexible timing",
};

/** Budget band teaser in the request's currency; "Budget: open to quotes" when unset. */
function budgetTeaser(min: number | null, max: number | null, country: string): string {
  if (min != null && max != null) return `Budget ${formatMinor(min, country)}–${formatMinor(max, country)}`;
  if (min != null) return `Budget from ${formatMinor(min, country)}`;
  if (max != null) return `Budget up to ${formatMinor(max, country)}`;
  return "Budget: open to quotes";
}

/** Price band for a quote in the request's currency. */
function priceText(min: number, max: number | null, country: string): string {
  return max != null && max !== min ? `${formatMinor(min, country)}–${formatMinor(max, country)}` : formatMinor(min, country);
}

/** The signed-up email for a live (non-deleted) user, or null. */
async function emailOf(userId: string): Promise<string | null> {
  const [u] = await db
    .select({ email: users.email, deletedAt: users.deletedAt })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!u || u.deletedAt) return null;
  return u.email;
}

/** email + phone + country for a live (non-deleted) user, or null. */
async function contactOf(userId: string): Promise<{ email: string; phone: string; country: string } | null> {
  const [u] = await db
    .select({ email: users.email, phone: users.phone, country: users.country, deletedAt: users.deletedAt })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!u || u.deletedAt) return null;
  return { email: u.email, phone: u.phone, country: u.country };
}

/**
 * Deliver one recipient's email + push, both fail-soft, neither awaited by the
 * caller. Email only goes out when the mailer is configured.
 */
function deliver(userId: string, email: string, mail: Mail, push: PushMessage, log: Log): void {
  if (mailerConfigured()) {
    void sendMail([mail], log).then(
      (r) => {
        if (r.failed > 0) log(`notification email not delivered (${r.failed} failed)`);
      },
      (err) => log(`notification email failed: ${String(err)}`),
    );
  }
  void (async () => {
    const tokens = await tokensForUser(userId);
    if (tokens.length) await sendPush(tokens, push, log);
  })().catch((err) => log(`notification push failed: ${String(err)}`));
}

/** Guard: run `fn` in the background, never letting it throw into the caller. */
function background(fn: () => Promise<void>, log: Log): void {
  void fn().catch((err) => log(`notify failed: ${String(err)}`));
}

export type NewLeadRequest = {
  id: string;
  categoryId: string;
  title: string;
  city: string;
  area: string | null;
  timing: string;
  budgetMinMinor: number | null;
  budgetMaxMinor: number | null;
  country: string;
  customerId: string;
};

/**
 * New lead → each matched pro's user. Category + city + timing + budget teaser;
 * NO customer contact (that's gated behind unlock). Link to the leads inbox.
 * Batches the emails in one sendMail call; pushes per pro.
 */
export function notifyNewLead(request: NewLeadRequest, proIds: string[], log: Log): void {
  if (proIds.length === 0) return;
  background(async () => {
    const [cat] = await db.select({ name: categories.name }).from(categories).where(eq(categories.id, request.categoryId)).limit(1);
    const categoryName = cat?.name ?? "A service";
    // Each matched pro's user (skip the actor/customer and deleted accounts).
    const rows = await db
      .select({ userId: proProfiles.userId, email: users.email, phone: users.phone, country: users.country })
      .from(proProfiles)
      .innerJoin(users, eq(users.id, proProfiles.userId))
      .where(and(inArray(proProfiles.id, proIds), isNull(users.deletedAt)));

    const where = request.area ? `${request.city} · ${request.area}` : request.city;
    const body =
      `New job matching your services on ProsVault.\n\n` +
      `${categoryName} — ${request.title}\n` +
      `${where}\n${TIMING_TEXT[request.timing] ?? request.timing}\n${budgetTeaser(request.budgetMinMinor, request.budgetMaxMinor, request.country)}\n\n` +
      `Open it in your leads to see more and send a quote. The customer's contact unlocks when you respond.`;
    const url = `${env.WEB_ORIGIN}/dashboard/leads`;
    const push: PushMessage = {
      title: "New job matching your services",
      body: `${categoryName} in ${request.city} — ${request.title}`,
      data: { kind: "lead", requestId: request.id },
    };
    // Short WhatsApp (IN) / SMS (US) alert — fail-soft, off unless Twilio is set.
    const smsBody = `New ProsVault job: ${categoryName} in ${request.city} — ${request.title}. Open your leads to quote: ${url}`;

    const mails: Mail[] = [];
    for (const r of rows) {
      if (r.userId === request.customerId) continue; // never notify the actor
      mails.push(actionMail(r.email, "New job matching your services", body, "View this lead", url, "You're getting this because the job matches your ProsVault service area and categories."));
      void sendPush(await tokensForUser(r.userId), push, log).catch((err) => log(`lead push failed: ${String(err)}`));
      if (smsConfigured()) void sendSms(r.phone, smsBody, r.country, log).catch((err) => log(`lead sms failed: ${String(err)}`));
    }
    if (mails.length && mailerConfigured()) {
      void sendMail(mails, log).then(
        (res) => {
          if (res.failed > 0) log(`new-lead emails: ${res.failed} failed`);
        },
        (err) => log(`new-lead emails failed: ${String(err)}`),
      );
    }
  }, log);
}

export type QuoteEvent = {
  requestId: string;
  requestTitle: string;
  country: string;
  customerId: string;
  proId: string;
  priceMinMinor: number;
  priceMaxMinor: number | null;
};

/**
 * New quote → the request's customer. Pro's business name + price; link to the
 * request detail. Actor is the quoting pro, so we skip if somehow the same user.
 */
export function notifyNewQuote(e: QuoteEvent, actorUserId: string, log: Log): void {
  background(async () => {
    if (e.customerId === actorUserId) return;
    const c = await contactOf(e.customerId);
    if (!c) return;
    const email = c.email;
    const [pro] = await db.select({ businessName: proProfiles.businessName }).from(proProfiles).where(eq(proProfiles.id, e.proId)).limit(1);
    const biz = pro?.businessName ?? "A pro";
    const price = priceText(e.priceMinMinor, e.priceMaxMinor, e.country);
    const body =
      `You've got a new quote on "${e.requestTitle}".\n\n${biz} quoted ${price}.\n\n` +
      `Open the job to see their message, compare quotes and hire.`;
    const url = `${env.WEB_ORIGIN}/dashboard/requests/${e.requestId}`;
    const mail = actionMail(email, `You've got a new quote on "${e.requestTitle}"`, body, "View the quote", url, "You're getting this because you posted this job on ProsVault.");
    const push: PushMessage = {
      title: "New quote on your job",
      body: `${biz} quoted ${price} on "${e.requestTitle}"`,
      data: { kind: "quote", requestId: e.requestId },
    };
    deliver(e.customerId, email, mail, push, log);
    if (smsConfigured() && c.phone) {
      const smsBody = `New quote on "${e.requestTitle}" — ${biz} quoted ${price}. View & hire on ProsVault: ${url}`;
      void sendSms(c.phone, smsBody, c.country, log).catch((err) => log(`quote sms failed: ${String(err)}`));
    }
  }, log);
}

export type AcceptEvent = {
  requestId: string;
  requestTitle: string;
  proId: string;
  customerId: string;
};

/**
 * Quote accepted → the quoting pro's user. Job title + "customer will contact
 * you" note; link to the pro's quotes. Actor is the customer.
 */
export function notifyQuoteAccepted(e: AcceptEvent, actorUserId: string, log: Log): void {
  background(async () => {
    const [pro] = await db.select({ userId: proProfiles.userId }).from(proProfiles).where(eq(proProfiles.id, e.proId)).limit(1);
    if (!pro || pro.userId === actorUserId) return;
    const email = await emailOf(pro.userId);
    if (!email) return;
    const body =
      `Good news — your quote on "${e.requestTitle}" was accepted. You've been hired!\n\n` +
      `The customer can now contact you directly to arrange the work and agree how they will pay you (ProsVault is not involved in the payment). ` +
      `Open your quotes for the details.`;
    const url = `${env.WEB_ORIGIN}/dashboard/quotes`;
    const mail = actionMail(email, "Your quote was accepted — you've been hired", body, "View your quotes", url, "You're getting this because you quoted on this job on ProsVault.");
    const push: PushMessage = {
      title: "Your quote was accepted",
      body: `You've been hired for "${e.requestTitle}"`,
      data: { kind: "accepted", requestId: e.requestId },
    };
    deliver(pro.userId, email, mail, push, log);
  }, log);
}

export type MessageEvent = {
  conversationId: string;
  requestId: string;
  customerId: string;
  proUserId: string;
  /** The sender's role; the OTHER party is notified. */
  senderRole: "customer" | "pro";
  snippet: string;
};

/**
 * New message → the OTHER party, throttled to at most once per 15 min per
 * (conversation, recipient). The throttle is a conditional UPDATE on the
 * recipient's *_notified_at column that only "wins" (and thus only sends) when
 * that column is null or older than the window — race-safe across concurrent
 * messages. The sender is never notified.
 */
export function notifyNewMessage(e: MessageEvent, log: Log): void {
  background(async () => {
    const recipientIsCustomer = e.senderRole === "pro";
    const recipientUserId = recipientIsCustomer ? e.customerId : e.proUserId;
    const col = recipientIsCustomer ? conversations.customerNotifiedAt : conversations.proNotifiedAt;

    // Claim the throttle slot: only update (and continue) if we're outside the window.
    const won = await db
      .update(conversations)
      .set(recipientIsCustomer ? { customerNotifiedAt: sql`now()` } : { proNotifiedAt: sql`now()` })
      .where(and(eq(conversations.id, e.conversationId), sql`${col} is null or ${col} < now() - interval '15 minutes'`))
      .returning({ id: conversations.id });
    if (won.length === 0) return; // throttled — a recent alert already went out

    const email = await emailOf(recipientUserId);
    const [req] = await db.select({ title: serviceRequests.title }).from(serviceRequests).where(eq(serviceRequests.id, e.requestId)).limit(1);
    const title = req?.title ?? "your job";
    const url = `${env.WEB_ORIGIN}/dashboard/messages`;
    const push: PushMessage = {
      title: `New message about "${title}"`,
      body: e.snippet,
      data: { kind: "message", conversationId: e.conversationId, requestId: e.requestId },
    };

    if (email) {
      const body = `You have a new message about "${title}" on ProsVault.\n\n"${e.snippet}"\n\nOpen your messages to read and reply.`;
      const mail = actionMail(email, `New message about "${title}"`, body, "Open messages", url, "You're getting this because you're part of this conversation on ProsVault. We'll wait at least 15 minutes before emailing you again about it.");
      deliver(recipientUserId, email, mail, push, log);
    } else {
      // No email (deleted/odd state) but the user may still have push tokens.
      void sendPush(await tokensForUser(recipientUserId), push, log).catch((err) => log(`message push failed: ${String(err)}`));
    }
  }, log);
}

export type NewBookingEvent = {
  bookingId: string;
  proId: string;
  /** The customer who booked (the actor — notify the PRO). */
  customerId: string;
  categoryName: string;
  /** Slot, preformatted in the pro's timezone by the route. */
  whenText: string;
  priceText: string | null;
};

/** New booking request → the pro's user (B3). Actor is the customer. */
export function notifyNewBooking(e: NewBookingEvent, log: Log): void {
  background(async () => {
    const [pro] = await db.select({ userId: proProfiles.userId }).from(proProfiles).where(eq(proProfiles.id, e.proId)).limit(1);
    if (!pro || pro.userId === e.customerId) return;
    const c = await contactOf(pro.userId);
    if (!c) return;
    const priceLine = e.priceText ? `\nPrice: ${e.priceText}` : "";
    const body =
      `You have a new booking request on ProsVault.\n\n${e.categoryName}\n${e.whenText}${priceLine}\n\n` +
      `Open your bookings to confirm or decline. You and the customer agree how they will pay you (ProsVault is not involved in the payment).`;
    const url = `${env.WEB_ORIGIN}/dashboard/bookings`;
    const mail = actionMail(c.email, "New booking request", body, "View bookings", url, "You're getting this because a customer booked a slot with you on ProsVault.");
    const push: PushMessage = { title: "New booking request", body: `${e.categoryName} — ${e.whenText}`, data: { kind: "booking", bookingId: e.bookingId } };
    deliver(pro.userId, c.email, mail, push, log);
    if (smsConfigured() && c.phone) {
      void sendSms(c.phone, `New ProsVault booking: ${e.categoryName}, ${e.whenText}. Confirm or decline: ${url}`, c.country, log).catch((err) => log(`booking sms failed: ${String(err)}`));
    }
  }, log);
}

export type BookingDecisionEvent = {
  bookingId: string;
  proId: string;
  /** The customer to notify. */
  customerId: string;
  status: "confirmed" | "declined" | "cancelled";
  whenText: string;
};

/** Booking confirmed/declined/cancelled by the pro → the customer (B3). */
export function notifyBookingDecision(e: BookingDecisionEvent, log: Log): void {
  background(async () => {
    const c = await contactOf(e.customerId);
    if (!c) return;
    const [pro] = await db.select({ businessName: proProfiles.businessName }).from(proProfiles).where(eq(proProfiles.id, e.proId)).limit(1);
    const biz = pro?.businessName ?? "The pro";
    const verb = e.status === "confirmed" ? "confirmed" : e.status === "declined" ? "declined" : "cancelled";
    const extra =
      e.status === "confirmed"
        ? "\n\nAgree on how to pay with your pro and pay them directly. ProsVault is not involved in the payment."
        : "\n\nOpen your bookings to pick another time or pro.";
    const body = `${biz} ${verb} your booking for ${e.whenText}.${extra}`;
    const url = `${env.WEB_ORIGIN}/dashboard/bookings`;
    const mail = actionMail(c.email, `Your booking was ${verb}`, body, "View bookings", url, "You're getting this because you booked a slot on ProsVault.");
    const push: PushMessage = { title: `Booking ${verb}`, body: `${biz} — ${e.whenText}`, data: { kind: "booking", bookingId: e.bookingId } };
    deliver(e.customerId, c.email, mail, push, log);
  }, log);
}

/** First ~140 chars of a message, collapsed to one line, for a notification snippet. */
export function messageSnippet(body: string): string {
  const one = body.replace(/\s+/g, " ").trim();
  return one.length > 140 ? `${one.slice(0, 139)}…` : one;
}
