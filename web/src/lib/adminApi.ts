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

export function adminVerifyPro(id: string) {
  return request<AdminProDecision>(`/admin/pros/${id}/verify`, { method: "POST" });
}

export function adminRejectPro(id: string) {
  return request<AdminProDecision>(`/admin/pros/${id}/reject`, { method: "POST" });
}
