"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { BadgeCheck, ShieldCheck } from "lucide-react";
import { api, errorMessage, type ProOwn } from "@/lib/api";
import { useAuth } from "@/lib/session";
import { ImageUploader } from "@/components/ImageUploader";
import { Alert, Badge, Button, Card, Spinner } from "@/components/ui";

const BADGE: Record<ProOwn["verification"], { tone: "neutral" | "green" | "amber" | "red"; label: string }> = {
  unverified: { tone: "neutral", label: "Not verified" },
  pending: { tone: "amber", label: "Under review" },
  verified: { tone: "green", label: "ID verified" },
  rejected: { tone: "red", label: "Rejected" },
};

export default function VerifyPage() {
  const { me, loading, refresh } = useAuth();
  const router = useRouter();
  const [pro, setPro] = useState<ProOwn | null>(null);
  const [idKeys, setIdKeys] = useState<string[]>([]);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!loading && !me) router.replace("/login?next=/pro/verify");
    if (!loading && me && !me.pro) router.replace("/pro/onboard");
  }, [loading, me, router]);

  useEffect(() => {
    if (me?.pro) api.myPro().then((r) => setPro(r.pro)).catch((e) => setErr(errorMessage(e)));
  }, [me]);

  if (loading || !me) return <Spinner />;
  if (err && !pro) return <main className="mx-auto max-w-lg px-4 py-12"><Alert>{err}</Alert></main>;
  if (!pro) return <Spinner />;

  const badge = BADGE[pro.verification];
  const canSubmit = pro.verification === "unverified" || pro.verification === "rejected";

  async function submit() {
    if (!idKeys[0]) return setErr("Upload a photo or PDF of your ID first.");
    setBusy(true);
    setErr("");
    try {
      const r = await api.submitKyc(idKeys[0]);
      setPro(r.pro);
      setIdKeys([]);
      await refresh();
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-lg px-4 py-12">
      <div className="mb-2 flex items-center gap-2">
        <ShieldCheck className="h-6 w-6 text-accent-strong" />
        <h1 className="text-2xl font-semibold">Get verified</h1>
      </div>
      <p className="mb-6 text-sm text-fg-muted">
        An ID verified badge helps customers trust you. Upload a government ID and our team reviews it. Your ID is private, and customers never see it. This is an ID check, not a background check.
      </p>

      <Card>
        <div className="flex items-center gap-2">
          <span className="text-sm font-medium">Status</span>
          <Badge tone={badge.tone}>
            {pro.verification === "verified" && <BadgeCheck className="h-3.5 w-3.5" />} {badge.label}
          </Badge>
        </div>

        {err && <div className="mt-4"><Alert>{err}</Alert></div>}

        {pro.verification === "verified" ? (
          <p className="mt-4 text-sm text-fg-muted">Your ID is verified. The badge shows on your profile and quotes.</p>
        ) : pro.verification === "pending" ? (
          <p className="mt-4 text-sm text-fg-muted">Your ID is under review. We&apos;ll update your badge once it&apos;s checked.</p>
        ) : (
          <div className="mt-4">
            {pro.verification === "rejected" && (
              <div className="mb-3"><Alert>Your last submission wasn&apos;t accepted. Upload a clearer ID and try again.</Alert></div>
            )}
            <ImageUploader
              purpose="kyc"
              value={idKeys}
              onChange={setIdKeys}
              max={1}
              label="Government ID"
              hint="A clear photo or PDF — passport, driver's licence, Aadhaar, etc."
            />
            <Button onClick={submit} loading={busy} disabled={!idKeys[0]} className="mt-2">
              Submit for verification
            </Button>
          </div>
        )}
      </Card>
    </main>
  );
}
