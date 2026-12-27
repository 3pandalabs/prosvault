// Payment-gateway seam for WALLET TOP-UPS (the only place ProsVault would hold
// stored value). Kept behind this interface so the rest of the app never imports
// a gateway SDK directly — flipping on real money is adding keys + PAYMENTS_ENABLED=true,
// not a rewrite. ALL gateway HTTP lives in THIS file (no SDKs: plain fetch against
// the documented REST endpoints). Webhooks confirm a top-up and credit the wallet;
// see routes/webhooks.ts and infra/payments.md.
//
// Design note (infra/regional-support.md §payments): the service payment from a
// customer to a pro never touches ProsVault (they arrange it between themselves and
// no payment details are collected). The ONLY custodial flow is a pro topping up lead credits, and even that
// is off by default. IN → Razorpay (Orders API, UPI/card checkout), US → Stripe
// (Checkout Session). Both correlate the later webhook by the topup id carried in
// the gateway's notes/metadata, and credit via applyWalletDelta(kind="topup").

import { env } from "../env.js";
import { DomainError } from "../lib/errors.js";
import type { Country } from "../lib/region.js";

export type TopupIntent = {
  provider: "razorpay" | "stripe" | "disabled";
  /** Opaque gateway id (order / checkout-session) stored as topup.providerRef. */
  reference: string;
  /** Where the client continues the payment (Stripe hosted Checkout), if any. */
  redirectUrl: string | null;
  /** What the gateway collects from the pro (amount + GST), minor units. */
  amountMinor: number;
  /** IN: fields to open Razorpay Checkout in the browser (key id is public). */
  razorpay?: { keyId: string; orderId: string };
  /** US: the Stripe Checkout URL to redirect to. */
  stripe?: { checkoutUrl: string };
};

export type CreateTopupInput = {
  /** Our topup row id — carried into gateway notes/metadata for webhook correlation. */
  topupId: string;
  proId: string;
  country: Country;
  /** Lead credits the pro will receive (the taxable value). */
  amountMinor: number;
  /** What the gateway charges (amountMinor + GST). */
  chargeMinor: number;
};

export interface TopupProvider {
  readonly name: string;
  createTopupIntent(input: CreateTopupInput): Promise<TopupIntent>;
}

// Default when PAYMENTS_ENABLED is false OR the region's keys are unset: refuses,
// so the free-marketplace build never accidentally takes money. The wallet route
// checks env first and returns PAYMENTS_DISABLED; this is the belt-and-braces fallback.
const disabledProvider: TopupProvider = {
  name: "disabled",
  async createTopupIntent() {
    throw new DomainError("PAYMENTS_DISABLED", "payments_disabled");
  },
};

async function gatewayFetch(url: string, init: RequestInit, gateway: string): Promise<Record<string, unknown>> {
  let res: Response;
  try {
    res = await fetch(url, init);
  } catch (cause) {
    throw new Error(`${gateway}_unreachable: ${(cause as Error)?.message ?? "fetch failed"}`);
  }
  const text = await res.text();
  let body: Record<string, unknown> = {};
  try {
    body = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    body = {};
  }
  if (!res.ok) {
    const err = (body.error as { description?: string } | undefined)?.description ?? res.statusText;
    throw new Error(`${gateway}_error ${res.status}: ${err}`);
  }
  return body;
}

// --- IN: Razorpay Orders API ------------------------------------------------
// POST /v1/orders with Basic auth (key_id:key_secret). The client then opens
// Razorpay Checkout with { key_id, order_id }. The webhook (payment.captured)
// carries order_id + notes.topupId, which we reconcile in routes/webhooks.ts.
const razorpayProvider: TopupProvider = {
  name: "razorpay",
  async createTopupIntent({ topupId, chargeMinor, amountMinor }) {
    const auth = Buffer.from(`${env.RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`).toString("base64");
    const body = await gatewayFetch(
      "https://api.razorpay.com/v1/orders",
      {
        method: "POST",
        headers: { authorization: `Basic ${auth}`, "content-type": "application/json" },
        body: JSON.stringify({
          amount: chargeMinor, // paise, inclusive of GST
          currency: "INR",
          receipt: topupId,
          notes: { topupId },
        }),
      },
      "razorpay",
    );
    const orderId = String(body.id);
    return {
      provider: "razorpay",
      reference: orderId,
      redirectUrl: null,
      amountMinor: chargeMinor,
      razorpay: { keyId: env.RAZORPAY_KEY_ID, orderId },
    };
  },
};

// --- US: Stripe Checkout Session --------------------------------------------
// POST /v1/checkout/sessions (form-encoded, Bearer secret). Returns a hosted
// `url` the client is redirected to. The webhook (checkout.session.completed)
// carries metadata.topupId, reconciled in routes/webhooks.ts.
const stripeProvider: TopupProvider = {
  name: "stripe",
  async createTopupIntent({ topupId, chargeMinor }) {
    const form = new URLSearchParams();
    form.set("mode", "payment");
    form.set("success_url", `${env.WEB_ORIGIN}/wallet?topup=success`);
    form.set("cancel_url", `${env.WEB_ORIGIN}/wallet?topup=cancelled`);
    form.set("client_reference_id", topupId);
    form.set("metadata[topupId]", topupId);
    form.set("payment_intent_data[metadata][topupId]", topupId);
    form.set("line_items[0][quantity]", "1");
    form.set("line_items[0][price_data][currency]", "usd");
    form.set("line_items[0][price_data][unit_amount]", String(chargeMinor)); // cents, incl. tax
    form.set("line_items[0][price_data][product_data][name]", "ProsVault lead credits");
    const body = await gatewayFetch(
      "https://api.stripe.com/v1/checkout/sessions",
      {
        method: "POST",
        headers: { authorization: `Bearer ${env.STRIPE_SECRET_KEY}`, "content-type": "application/x-www-form-urlencoded" },
        body: form.toString(),
      },
      "stripe",
    );
    const sessionId = String(body.id);
    const url = String(body.url ?? "");
    return {
      provider: "stripe",
      reference: sessionId,
      redirectUrl: url,
      amountMinor: chargeMinor,
      stripe: { checkoutUrl: url },
    };
  },
};

// Select the provider for a country. Off-switch (or missing keys for that region)
// -> disabledProvider, which throws PAYMENTS_DISABLED. This is the only selector;
// nothing else in the app decides which gateway to use.
export function topupProvider(country: Country): TopupProvider {
  if (!env.PAYMENTS_ENABLED) return disabledProvider;
  if (country === "IN") {
    return env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET ? razorpayProvider : disabledProvider;
  }
  if (country === "US") {
    return env.STRIPE_SECRET_KEY ? stripeProvider : disabledProvider;
  }
  return disabledProvider;
}
