"use client";

// Reports, blocks and the admin report queue (api/ROUTES.md "Safety"). Own module,
// like accountApi/adminApi, so lib/api.ts stays small.
import { request } from "./api";

export type ReportTarget = "pro" | "request" | "message" | "review" | "booking";
export type ReportReason = "spam" | "scam" | "harassment" | "inappropriate" | "other";
export const REPORT_REASONS: { value: ReportReason; label: string }[] = [
  { value: "scam", label: "Scam or fraud" },
  { value: "harassment", label: "Harassment, threats or hate" },
  { value: "inappropriate", label: "Sexual, violent or illegal content" },
  { value: "spam", label: "Spam or fake" },
  { value: "other", label: "Something else" },
];

export type BlockTarget = { proId: string } | { requestId: string } | { conversationId: string } | { bookingId: string };
export type Block = { id: string; label: string; createdAt: string };

export const sendReport = (b: { targetType: ReportTarget; targetId: string; reason: ReportReason; details?: string }) =>
  request<{ ok: boolean }>("/reports", { body: b });
export const blockUser = (t: BlockTarget) => request<{ block: Block }>("/blocks", { body: t });
export const listBlocks = () => request<{ blocks: Block[] }>("/blocks");
export const unblockUser = (id: string) => request<void>(`/blocks/${id}`, { method: "DELETE" });

export type ReportStatus = "open" | "reviewed" | "dismissed";
export type AdminReport = {
  id: string;
  targetType: ReportTarget;
  targetId: string;
  reason: string;
  details: string | null;
  contentSnapshot: string | null;
  status: ReportStatus;
  reviewNote: string | null;
  reviewedAt: string | null;
  createdAt: string;
  reporter: { id: string; email: string; displayName: string };
  reportedUser: { id: string; email: string; displayName: string; suspended: boolean } | null;
};
export type ReportAction = "none" | "remove_content" | "suspend_user";

export const adminReports = (status: ReportStatus) => request<{ reports: AdminReport[] }>(`/admin/reports?status=${status}`);
export const resolveReport = (id: string, b: { status: "reviewed" | "dismissed"; action?: ReportAction; note?: string }) =>
  request<{ ok: boolean }>(`/admin/reports/${id}/resolve`, { body: b });
export const unsuspendUser = (id: string) => request<{ ok: boolean }>(`/admin/users/${id}/unsuspend`, { method: "POST" });
