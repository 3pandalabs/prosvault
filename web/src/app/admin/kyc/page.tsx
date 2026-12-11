"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { ExternalLink, FileText, Lock, ShieldCheck } from "lucide-react";
import { errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/session";
import { adminKyc, adminRejectPro, adminVerifyPro, type AdminKycPro, type KycVerification } from "@/lib/adminApi";
import { Alert, Badge, Button, Card, Select, Spinner } from "@/components/ui";

const STATUSES: KycVerification[] = ["pending", "verified", "rejected", "unverified"];

const BADGE: Record<KycVerification, { tone: "neutral" | "green" | "amber" | "red"; label: string }> = {
  unverified: { tone: "neutral", label: "Not verified" },
  pending: { tone: "amber", label: "Pending" },
  verified: { tone: "green", label: "Verified" },
  rejected: { tone: "red", label: "Rejected" },
};

function isStatus(v: string | null): v is KycVerification {
  return v !== null && (STATUSES as string[]).includes(v);
}

function isPdf(pro: AdminKycPro): boolean {
  const key = pro.idProofKey ?? "";
  if (/\.pdf$/i.test(key)) return true;
  // Fall back to the presigned URL's path (before any query string).
  const url = pro.idProofUrl ?? "";
  return /\.pdf($|\?)/i.test(url.split("?")[0]);
}

function KycReview() {
  const { me, loading } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const isAdmin = me?.user.isPlatformAdmin === true;

  const initial = params.get("status");
  const [status, setStatus] = useState<KycVerification>(isStatus(initial) ? initial : "pending");
  const [pros, setPros] = useState<AdminKycPro[] | null>(null);
  const [err, setErr] = useState("");
  const [success, setSuccess] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    if (!loading && !me) router.replace("/login?next=/admin/kyc");
  }, [loading, me, router]);

  const load = useCallback(
    async (s: KycVerification) => {
      setPros(null);
      setErr("");
      try {
        const r = await adminKyc(s);
        setPros(r.pros);
      } catch (e) {
        setPros([]);
        setErr(errorMessage(e));
      }
    },
    [],
  );

  useEffect(() => {
    if (isAdmin) void load(status);
  }, [isAdmin, status, load]);

  async function decide(id: string, action: "verify" | "reject") {
    setBusyId(id);
    setErr("");
    setSuccess("");
    try {
      if (action === "verify") await adminVerifyPro(id);
      else await adminRejectPro(id);
      setSuccess(action === "verify" ? "Pro verified." : "Pro rejected.");
      await load(status);
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setBusyId(null);
    }
  }

  if (loading || !me) return <Spinner />;

  if (!isAdmin) {
    return (
      <main className="mx-auto max-w-lg px-4 py-20 text-center">
        <Lock className="mx-auto mb-3 h-8 w-8 text-fg-muted" />
        <h1 className="text-xl font-semibold">Not authorized</h1>
        <p className="mt-2 text-sm text-fg-muted">You don&apos;t have access to this page.</p>
        <Link href="/dashboard" className="mt-4 inline-block text-sm font-medium text-accent-strong hover:underline">
          Back to dashboard
        </Link>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-4xl px-4 py-10">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-6 w-6 text-accent-strong" />
          <h1 className="text-2xl font-semibold">KYC review</h1>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/admin" className="text-sm font-medium text-accent-strong hover:underline">
            Admin
          </Link>
          <Select
            value={status}
            onChange={(e) => setStatus(e.target.value as KycVerification)}
            className="w-auto"
            aria-label="Filter by status"
          >
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </Select>
        </div>
      </div>

      {err && (
        <div className="mb-4">
          <Alert>{err}</Alert>
        </div>
      )}
      {success && (
        <div className="mb-4">
          <Alert tone="success">{success}</Alert>
        </div>
      )}

      {pros === null ? (
        <Spinner />
      ) : pros.length === 0 ? (
        <Card className="text-center text-fg-muted">No pros with status &ldquo;{status}&rdquo;.</Card>
      ) : (
        <div className="space-y-4">
          {pros.map((pro) => {
            const badge = BADGE[pro.verification];
            const pdf = isPdf(pro);
            const busy = busyId === pro.id;
            return (
              <Card key={pro.id}>
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{pro.businessName}</span>
                      <Badge tone={badge.tone}>{badge.label}</Badge>
                    </div>
                    <p className="mt-1 break-words text-sm text-fg-muted">
                      {pro.user.displayName} · {pro.user.email}
                    </p>
                    <p className="mt-0.5 text-sm text-fg-muted">
                      {pro.city}, {pro.country} · submitted {new Date(pro.createdAt).toLocaleDateString()}
                      {pro.verifiedAt ? ` · decided ${new Date(pro.verifiedAt).toLocaleDateString()}` : ""}
                    </p>
                  </div>

                  {pro.verification === "pending" && (
                    <div className="flex shrink-0 gap-2">
                      <Button size="sm" onClick={() => decide(pro.id, "verify")} loading={busy} disabled={busy}>
                        Verify
                      </Button>
                      <Button variant="danger" size="sm" onClick={() => decide(pro.id, "reject")} loading={busy} disabled={busy}>
                        Reject
                      </Button>
                    </div>
                  )}
                </div>

                <div className="mt-4 border-t border-line pt-4">
                  <p className="mb-2 text-xs font-medium uppercase tracking-wide text-fg-muted">ID proof</p>
                  {!pro.idProofUrl ? (
                    <p className="text-sm text-fg-muted">No ID uploaded.</p>
                  ) : pdf ? (
                    <a
                      href={pro.idProofUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-sm font-medium text-accent-strong hover:underline"
                    >
                      <FileText className="h-4 w-4" /> View ID (PDF) <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  ) : (
                    <a href={pro.idProofUrl} target="_blank" rel="noopener noreferrer" className="inline-block">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={pro.idProofUrl}
                        alt={`ID proof for ${pro.businessName}`}
                        className="max-h-80 w-auto max-w-full rounded-lg border border-line"
                      />
                    </a>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </main>
  );
}

export default function AdminKycPage() {
  return (
    <Suspense fallback={<Spinner />}>
      <KycReview />
    </Suspense>
  );
}
