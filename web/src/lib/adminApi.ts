"use client";

// Admin-only endpoints (api/src/routes/admin.ts, guarded by requirePlatformAdmin
// — the API returns 404 to non-admins, so the whole surface is invisible to them).
// Kept out of lib/api.ts deliberately to avoid merge conflicts on that file.

import { type Country, request } from "./api";

export type KycVerification = "unverified" | "pending" | "verified" | "rejected";

export type AdminKycPro = {
  id: string;
  businessName: string;
  country: Country;
  city: string;
  verification: KycVerification;
  verifiedAt: string | null;
  createdAt: string;
  user: { id: string; email: string; displayName: string };
  idProofKey: string | null;
  idProofUrl: string | null;
};

export type AdminKycResponse = { pros: AdminKycPro[] };

// The decision endpoints echo back a slim pro shape.
export type AdminProDecision = { pro: { id: string; verification: KycVerification; verifiedAt: string | null } };

export function adminKyc(status: KycVerification) {
  return request<AdminKycResponse>(`/admin/kyc?status=${status}`);
}

// GET /admin/stats — platform-wide dashboard aggregates. Money is integer minor
// units split by currency (IN=INR, US=USD); rates are fractions in [0,1].
type ByCountry = { IN: number; US: number };

export type AdminStats = {
  users: { total: number; emailVerified: number; byCountry: ByCountry; newLast7d: number; newLast30d: number };
  pros: {
    total: number;
    active: number;
    paused: number;
    verified: number;
    pendingKyc: number;
    unverified: number;
    byCountry: ByCountry;
    withNoLeads: number;
    newLast7d: number;
  };
  requests: {
    total: number;
    byStatus: { open: number; matched: number; closed: number; expired: number };
    byCountry: ByCountry;
    newLast7d: number;
    newLast30d: number;
    openWithNoQuotes: number;
  };
  leads: {
    total: number;
    byStatus: { available: number; unlocked: number; passed: number; expired: number };
    unlockRate: number;
  };
  quotes: {
    total: number;
    byStatus: { sent: number; accepted: number; declined: number; withdrawn: number };
    avgPerRequest: number;
    acceptanceRate: number;
  };
  reviews: { total: number; avgStars: number };
  conversion: { requestsMatchedRate: number };
  money: {
    walletBalanceTotalMinor: ByCountry;
    topupsCount: ByCountry;
    topupsTotalMinor: ByCountry;
    gstCollectedMinor: ByCountry;
    leadChargeRevenueMinor: ByCountry;
  };
  topCategories: { slug: string; name: string; count: number }[];
  topCities: { city: string; count: number }[];
  recent: {
    signups: { displayName: string; country: Country; createdAt: string }[];
    requests: { title: string; city: string; status: string; createdAt: string }[];
  };
};

export function adminStats() {
  return request<AdminStats>("/admin/stats");
}

export function adminVerifyPro(id: string) {
  return request<AdminProDecision>(`/admin/pros/${id}/verify`, { method: "POST" });
}

export function adminRejectPro(id: string) {
  return request<AdminProDecision>(`/admin/pros/${id}/reject`, { method: "POST" });
}
