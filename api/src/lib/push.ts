// Expo push delivery. Sends to the Expo push service over HTTPS (no SDK), in
// chunks of <=100 as Expo requires. Like the mailer, EVERY send fails soft:
// errors are logged and swallowed, never thrown into the request path. No user
// action may fail because a push didn't go out.
//
// Tokens Expo reports as DeviceNotRegistered (app uninstalled, token rotated)
// are pruned from push_tokens so we stop trying them.

import { eq, inArray } from "drizzle-orm";
import { db } from "../db/index.js";
import { pushTokens } from "../db/schema.js";
import { env } from "../env.js";

const EXPO_SEND_URL = "https://exp.host/--/api/v2/push/send";
const CHUNK = 100;

export type PushMessage = { title: string; body: string; data?: Record<string, unknown> };

/** An Expo push token looks like ExponentPushToken[xxxx] or ExpoPushToken[xxxx]. */
export function isExpoPushToken(token: string): boolean {
  return /^Expo(nent)?PushToken\[[^\]]+\]$/.test(token);
}

/** All registered push tokens for a user (may be empty). */
export async function tokensForUser(userId: string): Promise<string[]> {
  const rows = await db
    .select({ token: pushTokens.token })
    .from(pushTokens)
    .where(eq(pushTokens.userId, userId));
  return rows.map((r) => r.token);
}

type ExpoTicket = { status: "ok" | "error"; message?: string; details?: { error?: string } };

function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

/**
 * Send a push to the given Expo tokens. Fail-soft: never throws. Prunes any
 * token Expo flags as DeviceNotRegistered. Returns the number delivered-ok.
 */
export async function sendPush(tokens: string[], msg: PushMessage, log: (m: string) => void): Promise<number> {
  const valid = tokens.filter(isExpoPushToken);
  if (valid.length === 0) return 0;

  const headers: Record<string, string> = {
    accept: "application/json",
    "content-type": "application/json",
  };
  if (env.EXPO_ACCESS_TOKEN) headers.authorization = `Bearer ${env.EXPO_ACCESS_TOKEN}`;

  let ok = 0;
  const dead: string[] = [];

  for (const group of chunk(valid, CHUNK)) {
    const payload = group.map((to) => ({
      to,
      title: msg.title,
      body: msg.body,
      sound: "default" as const,
      ...(msg.data ? { data: msg.data } : {}),
    }));
    try {
      const res = await fetch(EXPO_SEND_URL, {
        method: "POST",
        headers,
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) {
        const text = await res.text().catch(() => "");
        log(`expo push error ${res.status}: ${text.slice(0, 300)}`);
        continue;
      }
      const body = (await res.json()) as { data?: ExpoTicket[] };
      const tickets = body.data ?? [];
      tickets.forEach((t, i) => {
        if (t.status === "ok") {
          ok++;
        } else {
          log(`expo ticket error for ${group[i]}: ${t.message ?? t.details?.error ?? "unknown"}`);
          if (t.details?.error === "DeviceNotRegistered") dead.push(group[i]);
        }
      });
    } catch (err) {
      log(`expo push unreachable: ${String(err)}`);
    }
  }

  if (dead.length) {
    try {
      await db.delete(pushTokens).where(inArray(pushTokens.token, dead));
      log(`pruned ${dead.length} DeviceNotRegistered push token(s)`);
    } catch (err) {
      log(`failed to prune dead push tokens: ${String(err)}`);
    }
  }

  return ok;
}
