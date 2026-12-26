// WhatsApp (IN) / SMS (US) notifications via Twilio. Fail-soft and OFF unless the
// TWILIO_* creds are set — mirrors the mailer: a send failure only logs, never
// throws, and no user action depends on it (CLAUDE.md). Twilio does both channels
// through the same Messages endpoint; only the From/To prefix differs
// (whatsapp:+<e164> vs a bare +<e164>). No SDK — plain fetch, like payments/provider.
import { env } from "../env.js";
import { regionFor } from "./region.js";

type Log = (msg: string) => void;

export function smsConfigured(): boolean {
  return Boolean(env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN);
}

// IN → WhatsApp (needs TWILIO_WHATSAPP_FROM); US → SMS (needs TWILIO_SMS_FROM).
// null when that region's sender isn't configured.
function channelFor(country: string): { kind: "whatsapp" | "sms"; from: string } | null {
  if (regionFor(country).country === "IN") {
    return env.TWILIO_WHATSAPP_FROM ? { kind: "whatsapp", from: env.TWILIO_WHATSAPP_FROM } : null;
  }
  return env.TWILIO_SMS_FROM ? { kind: "sms", from: env.TWILIO_SMS_FROM } : null;
}

// Send one message to `to` (E.164, e.g. +9199...). Returns true when Twilio accepts
// it (2xx). Never throws; a no-op returning false when unconfigured, `to` is empty,
// or the region's sender is unset.
export async function sendSms(to: string, body: string, country: string, log: Log): Promise<boolean> {
  if (!smsConfigured() || !to) return false;
  const ch = channelFor(country);
  if (!ch) {
    log(`sms: no ${regionFor(country).country} sender configured; skipped`);
    return false;
  }
  const toAddr = ch.kind === "whatsapp" ? `whatsapp:${to}` : to;
  const auth = Buffer.from(`${env.TWILIO_ACCOUNT_SID}:${env.TWILIO_AUTH_TOKEN}`).toString("base64");
  const form = new URLSearchParams({ To: toAddr, From: ch.from, Body: body });
  try {
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${env.TWILIO_ACCOUNT_SID}/Messages.json`, {
      method: "POST",
      headers: { authorization: `Basic ${auth}`, "content-type": "application/x-www-form-urlencoded" },
      body: form,
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      log(`sms ${ch.kind} not sent (${res.status})`);
      return false;
    }
    return true;
  } catch (err) {
    log(`sms ${ch.kind} error: ${String(err)}`);
    return false;
  }
}
