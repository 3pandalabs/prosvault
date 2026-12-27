"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Flag, Lock } from "lucide-react";
import { errorMessage } from "@/lib/api";
import { adminReports, type AdminReport, type ReportAction, type ReportStatus, resolveReport, unsuspendUser } from "@/lib/safetyApi";
import { useAuth } from "@/lib/session";
import { Alert, Badge, Button, Card, Select, Spinner } from "@/components/ui";

const STATUSES: ReportStatus[] = ["open", "reviewed", "dismissed"];

export default function AdminReportsPage() {
  const { me, loading } = useAuth();
  const router = useRouter();
  const isAdmin = me?.user.isPlatformAdmin === true;
  const [status, setStatus] = useState<ReportStatus>("open");
  const [reports, setReports] = useState<AdminReport[] | null>(null);
  const [err, setErr] = useState("");
  const [busyId, setBusyId] = useState("");

  useEffect(() => {
    if (!loading && !me) router.replace("/login?next=/admin/reports");
  }, [loading, me, router]);

  const load = useCallback(async (s: ReportStatus) => {
    try {
      setReports((await adminReports(s)).reports);
    } catch (e) {
      setReports([]);
      setErr(errorMessage(e));
    }
  }, []);

  useEffect(() => {
    if (isAdmin) void load(status);
  }, [isAdmin, status, load]);

  async function run(id: string, fn: () => Promise<unknown>) {
    setBusyId(id);
    setErr("");
    try {
      await fn();
      await load(status);
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setBusyId("");
    }
  }

  function resolve(r: AdminReport, s: "reviewed" | "dismissed", action: ReportAction = "none") {
    if (action === "suspend_user" && !window.confirm(`Suspend ${r.reportedUser?.email}? They will be signed out and their profile hidden.`)) return;
    if (action === "remove_content" && !window.confirm("Remove this content for everyone?")) return;
    void run(r.id, () => resolveReport(r.id, { status: s, action }));
  }

  if (loading || !me) return <Spinner />;
  if (!isAdmin) {
    return (
      <main className="mx-auto max-w-lg px-4 py-20 text-center">
        <Lock className="mx-auto mb-3 h-8 w-8 text-fg-muted" />
        <h1 className="text-xl font-semibold">Not authorized</h1>
        <Link href="/dashboard" className="mt-4 inline-block text-sm font-medium text-accent-strong hover:underline">
          Back to dashboard
        </Link>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-4xl px-4 py-10">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="flex items-center gap-2 text-2xl font-semibold">
          <Flag className="h-6 w-6 text-accent-strong" /> Reports
        </h1>
        <div className="flex items-center gap-2">
          <Link href="/admin" className="text-sm font-medium text-accent-strong hover:underline">
            Admin
          </Link>
          <Select value={status} onChange={(e) => { setReports(null); setStatus(e.target.value as ReportStatus); }} className="w-auto" aria-label="Filter by status">
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </Select>
        </div>
      </div>

      {err && <div className="mb-4"><Alert>{err}</Alert></div>}

      {reports === null ? (
        <Spinner />
      ) : reports.length === 0 ? (
        <Card className="text-center text-fg-muted">No {status} reports.</Card>
      ) : (
        <div className="space-y-4">
          {reports.map((r) => {
            const busy = busyId === r.id;
            const canRemove = r.targetType === "message" || r.targetType === "review" || r.targetType === "request";
            return (
              <Card key={r.id}>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="accent">{r.targetType}</Badge>
                  <Badge tone="amber">{r.reason}</Badge>
                  {r.reportedUser?.suspended && <Badge tone="red">suspended</Badge>}
                  <span className="text-xs text-fg-muted">{new Date(r.createdAt).toLocaleString()}</span>
                  {r.targetType === "pro" && (
                    <Link href={`/pros/${r.targetId}`} className="text-xs text-accent-strong hover:underline">
                      Open profile
                    </Link>
                  )}
                </div>
                {r.contentSnapshot?.trim() && (
                  <p className="mt-3 whitespace-pre-wrap break-words rounded-lg bg-bg-subtle p-3 text-sm">{r.contentSnapshot}</p>
                )}
                {r.details && <p className="mt-2 break-words text-sm">Reporter says: {r.details}</p>}
                <p className="mt-2 break-words text-xs text-fg-muted">
                  About {r.reportedUser ? `${r.reportedUser.displayName} (${r.reportedUser.email})` : "unknown"} · from {r.reporter.displayName} (
                  {r.reporter.email})
                </p>
                {r.reviewNote && <p className="mt-1 text-xs text-fg-muted">Outcome: {r.reviewNote}</p>}
                <div className="mt-4 flex flex-wrap gap-2">
                  {r.status === "open" && (
                    <>
                      {canRemove && (
                        <Button size="sm" variant="danger" disabled={busy} onClick={() => resolve(r, "reviewed", "remove_content")}>
                          Remove content
                        </Button>
                      )}
                      {r.reportedUser && !r.reportedUser.suspended && (
                        <Button size="sm" variant="danger" disabled={busy} onClick={() => resolve(r, "reviewed", "suspend_user")}>
                          Suspend user
                        </Button>
                      )}
                      <Button size="sm" variant="outline" disabled={busy} onClick={() => resolve(r, "reviewed")}>
                        Resolve
                      </Button>
                      <Button size="sm" variant="ghost" disabled={busy} onClick={() => resolve(r, "dismissed")}>
                        Dismiss
                      </Button>
                    </>
                  )}
                  {r.reportedUser?.suspended && (
                    <Button size="sm" variant="outline" disabled={busy} onClick={() => run(r.id, () => unsuspendUser(r.reportedUser!.id))}>
                      Lift suspension
                    </Button>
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
