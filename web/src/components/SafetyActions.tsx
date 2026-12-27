"use client";

// "Report" and "Block" actions, used wherever one user sees another's content: pro
// profiles, reviews, quotes, leads, bookings and chat.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Ban, Flag } from "lucide-react";
import { errorMessage } from "@/lib/api";
import { blockUser, REPORT_REASONS, sendReport, type BlockTarget, type ReportReason, type ReportTarget } from "@/lib/safetyApi";
import { useAuth } from "@/lib/session";
import { Alert, Button, Field, Select, Textarea } from "./ui";

const LINK = "inline-flex items-center gap-1 text-xs text-fg-muted hover:text-fg hover:underline";

export function SafetyActions({
  report,
  block,
  ownProId,
  onBlocked,
  compact,
}: {
  report?: { targetType: ReportTarget; targetId: string };
  block?: BlockTarget;
  /** Hide everything when the signed-in user owns this pro profile. */
  ownProId?: string;
  onBlocked?: () => void;
  /** Icon-only report button (chat bubbles). */
  compact?: boolean;
}) {
  const { me } = useAuth();
  const router = useRouter();
  const [dialog, setDialog] = useState<"report" | "block" | null>(null);

  if (ownProId && me?.pro?.id === ownProId) return null;

  function open(which: "report" | "block") {
    if (!me) router.push(`/login?next=${encodeURIComponent(window.location.pathname)}`);
    else setDialog(which);
  }

  return (
    <>
      <span className="inline-flex items-center gap-4">
        {report && (
          <button type="button" className={LINK} onClick={() => open("report")} aria-label="Report" title="Report">
            <Flag className="h-3.5 w-3.5" /> {!compact && "Report"}
          </button>
        )}
        {block && (
          <button type="button" className={LINK} onClick={() => open("block")} aria-label="Block" title="Block">
            <Ban className="h-3.5 w-3.5" /> {!compact && "Block"}
          </button>
        )}
      </span>
      {dialog === "report" && report && <ReportDialog target={report} onClose={() => setDialog(null)} />}
      {dialog === "block" && block && (
        <BlockDialog
          target={block}
          onClose={() => setDialog(null)}
          onBlocked={() => {
            setDialog(null);
            onBlocked?.();
          }}
        />
      )}
    </>
  );
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/40 text-left sm:items-center sm:p-4"
      onClick={(e) => {
        e.stopPropagation();
        onClose();
      }}
    >
      <div role="dialog" aria-modal="true" aria-label={title} className="w-full max-w-md rounded-t-2xl bg-card p-5 text-fg shadow-xl sm:rounded-2xl" onClick={(e) => e.stopPropagation()}>
        <h2 className="mb-3 text-lg font-semibold">{title}</h2>
        {children}
      </div>
    </div>
  );
}

function ReportDialog({ target, onClose }: { target: { targetType: ReportTarget; targetId: string }; onClose: () => void }) {
  const [reason, setReason] = useState<ReportReason>("scam");
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState("");

  async function submit() {
    setBusy(true);
    setErr("");
    try {
      await sendReport({ ...target, reason, details: details.trim() || undefined });
      setSent(true);
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Report" onClose={onClose}>
      {sent ? (
        <>
          <Alert tone="success">Thank you. Our team will look at this. The other person isn&apos;t told who reported them.</Alert>
          <Button className="mt-4 w-full" onClick={onClose}>
            Done
          </Button>
        </>
      ) : (
        <>
          {err && <div className="mb-3"><Alert>{err}</Alert></div>}
          <Field label="What's wrong?" htmlFor="report-reason">
            <Select id="report-reason" value={reason} onChange={(e) => setReason(e.target.value as ReportReason)}>
              {REPORT_REASONS.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Details (optional)" htmlFor="report-details">
            <Textarea id="report-details" rows={3} maxLength={2000} value={details} onChange={(e) => setDetails(e.target.value)} />
          </Field>
          <p className="mb-4 text-xs text-fg-muted">
            See our{" "}
            <Link href="/community-rules" className="underline">
              Community rules
            </Link>
            . If you are in danger, call your local emergency number first.
          </p>
          <div className="flex gap-3">
            <Button className="flex-1" loading={busy} onClick={submit}>
              Send report
            </Button>
            <Button variant="outline" disabled={busy} onClick={onClose}>
              Cancel
            </Button>
          </div>
        </>
      )}
    </Modal>
  );
}

function BlockDialog({ target, onClose, onBlocked }: { target: BlockTarget; onClose: () => void; onBlocked: () => void }) {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [err, setErr] = useState("");

  async function submit() {
    setBusy(true);
    setErr("");
    try {
      await blockUser(target);
      setDone(true);
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Block this person?" onClose={done ? onBlocked : onClose}>
      {done ? (
        <>
          <Alert tone="success">Blocked. You can undo this in Profile → Blocked people.</Alert>
          <Button className="mt-4 w-full" onClick={onBlocked}>
            Done
          </Button>
        </>
      ) : (
        <>
          {err && <div className="mb-3"><Alert>{err}</Alert></div>}
          <p className="mb-4 text-sm text-fg-muted">
            You won&apos;t be able to message each other, and you won&apos;t be matched on new jobs or bookings. We don&apos;t tell them.
            A booking or hire you already agreed stays in place until you cancel it.
          </p>
          <div className="flex gap-3">
            <Button variant="danger" className="flex-1" loading={busy} onClick={submit}>
              Block
            </Button>
            <Button variant="outline" disabled={busy} onClick={onClose}>
              Cancel
            </Button>
          </div>
        </>
      )}
    </Modal>
  );
}
