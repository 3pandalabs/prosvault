// Payment-gateway seam for WALLET TOP-UPS (the only place ProsVault would hold
// stored value). Kept behind this interface so the rest of the app never imports
// a gateway SDK directly — flipping on real money is adding an implementation
// here plus PAYMENTS_ENABLED=true, not a rewrite.
//
// Design note (infra/regional-support.md §payments): the service payment from a
// customer to a pro is ALWAYS no-custody (lib/paymentRail.ts — UPI / US P2P deep
// links). The ONLY custodial flow is a pro topping up lead credits, and even
// that is off by default. When it ships: IN via Razorpay (UPI collect/mandate),
// US via Stripe. Both would create a topup intent here and confirm it via a
// webhook that calls applyWalletDelta(kind="topup").

import { env } from "../env.js";
import { DomainError } from "../lib/errors.js";

export type TopupIntent = {
  provider: string;
  /** Opaque id to correlate the later webhook confirmation. */
  reference: string;
  /** Where the client continues the payment (hosted page / UPI intent), if any. */
  redirectUrl: string | null;
  amountMinor: number;
};

export interface TopupProvider {
  readonly name: string;
  createTopupIntent(input: { proId: string; amountMinor: number; country: "IN" | "US" }): Promise<TopupIntent>;
}

// Default when PAYMENTS_ENABLED is false: refuses, so the free-marketplace build
// never accidentally takes money. The wallet route checks env first and returns
// PAYMENTS_DISABLED; this is the belt-and-braces fallback.
const disabledProvider: TopupProvider = {
  name: "disabled",
  async createTopupIntent() {
    throw new DomainError("PAYMENTS_DISABLED", "payments_disabled");
  },
};

// TODO(payments): add razorpayProvider (IN) and stripeProvider (US) here, select
// by `country`, and wire their webhooks to applyWalletDelta. See the design doc.
export function topupProvider(): TopupProvider {
  if (!env.PAYMENTS_ENABLED) return disabledProvider;
  // No gateway wired yet even when the flag is on — fail loud rather than
  // silently pretend to charge.
  return disabledProvider;
}
