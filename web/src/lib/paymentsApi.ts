"use client";

// Wallet top-up + invoices client. Kept OUT of lib/api.ts on purpose (that file
// is a merge hot-spot): this reuses the same `request` transport and the shared
// WalletView type, and adds only the payment-flow calls. The gateway choice
// (Razorpay IN / Stripe US) is the server's; the client just opens what it's told.

import { request, type WalletView } from "./api";

// GET /wallet, extended with the GST rate so the top-up form can preview
// amount + GST + total before the pro commits. (api.wallet() returns WalletView
// without it; this is the same endpoint with the extra field typed.)
export type WalletViewExt = WalletView & { gstRateBps: number };

export type TopupRazorpay = { keyId: string; orderId: string };
export type TopupStripe = { checkoutUrl: string };

export type TopupResponse = {
  topupId: string;
  provider: "razorpay" | "stripe";
  currency: string;
  amountMinor: number;
  gstMinor: number;
  totalMinor: number;
  gstRateBps: number;
  redirectUrl: string | null;
  razorpay: TopupRazorpay | null;
  stripe: TopupStripe | null;
};

export type Invoice = {
  id: string;
  invoiceNumber: string | null;
  provider: "razorpay" | "stripe";
  amountMinor: number;
  gstMinor: number;
  totalMinor: number;
  gstRateBps: number;
  paidAt: string | null;
};
export type InvoicesResponse = { currency: string; gstNumber: string | null; invoices: Invoice[] };

export const paymentsApi = {
  wallet: () => request<WalletViewExt>("/wallet"),
  topup: (amountMinor: number) => request<TopupResponse>("/wallet/topup", { body: { amountMinor } }),
  invoices: () => request<InvoicesResponse>("/wallet/invoices"),
};

// Mirror of the API's integer GST math (payments/gst.ts), for the live preview.
export function previewGst(amountMinor: number, rateBps: number) {
  const gstMinor = Math.floor((amountMinor * rateBps + 5000) / 10000);
  return { amountMinor, gstMinor, totalMinor: amountMinor + gstMinor };
}
