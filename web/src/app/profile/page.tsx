"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { BadgeCheck, Mail, Phone, ShieldCheck, User as UserIcon, Wallet } from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/session";
import { Alert, Badge, Button, Card, Field, Input, Spinner } from "@/components/ui";

const COUNTRY_NAMES: Record<string, string> = { IN: "India", US: "United States" };

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" });
  } catch {
    return iso;
  }
}

export default function ProfilePage() {
  const { me, loading, refresh } = useAuth();
  const router = useRouter();

  const [editing, setEditing] = useState(false);
  const [displayName, setDisplayName] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [saved, setSaved] = useState(false);
  const [resendState, setResendState] = useState<"idle" | "sending" | "sent">("idle");

  // Redirect to login if we finished loading and there's no session.
  useEffect(() => {
    if (!loading && !me) router.replace("/login?next=/profile");
  }, [loading, me, router]);

  function startEdit() {
    if (!me) return;
    setDisplayName(me.user.displayName);
    setPhone(me.user.phone);
    setErr("");
    setSaved(false);
    setEditing(true);
  }

  async function save() {
    setErr("");
    setBusy(true);
    try {
      await api.updateMe({ displayName: displayName.trim(), phone: phone.trim() });
      await refresh();
      setEditing(false);
      setSaved(true);
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function resendVerification() {
    setResendState("sending");
    try {
      await api.resendVerify();
      setResendState("sent");
    } catch {
      setResendState("idle");
    }
  }

  if (loading || !me) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-12">
        <Spinner />
      </main>
    );
  }

  const { user, pro } = me;

  return (
    <main className="mx-auto max-w-2xl px-4 py-10">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Your profile</h1>
        {!editing && (
          <Button size="sm" variant="outline" onClick={startEdit}>
            Edit
          </Button>
        )}
      </div>

      {saved && (
        <div className="mb-4">
          <Alert tone="success">Profile updated.</Alert>
        </div>
      )}

      <Card>
        <div className="mb-5 flex items-center gap-4">
          <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-accent/10 text-accent-strong">
            <UserIcon className="h-7 w-7" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-lg font-semibold text-fg">{user.displayName}</p>
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              {user.isPlatformAdmin && (
                <Badge tone="accent">
                  <ShieldCheck className="h-3 w-3" /> Platform admin
                </Badge>
              )}
              {pro ? (
                <Badge tone="green">Pro · {pro.status}</Badge>
              ) : (
                <Badge tone="neutral">Customer</Badge>
              )}
            </div>
          </div>
        </div>

        {editing ? (
          <div>
            {err && (
              <div className="mb-4">
                <Alert>{err}</Alert>
              </div>
            )}
            <Field label="Display name" htmlFor="displayName">
              <Input id="displayName" value={displayName} onChange={(e) => setDisplayName(e.target.value)} autoComplete="name" />
            </Field>
            <Field label="Phone" htmlFor="phone" hint="Used so a customer or pro can reach you about a job.">
              <Input id="phone" value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel" inputMode="tel" />
            </Field>
            <div className="flex gap-3">
              <Button loading={busy} onClick={save}>
                Save changes
              </Button>
              <Button variant="outline" disabled={busy} onClick={() => setEditing(false)}>
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <dl className="divide-y divide-line text-sm">
            <Row icon={<Mail className="h-4 w-4" />} label="Email">
              <span className="break-all">{user.email}</span>
              {user.emailVerified ? (
                <Badge tone="green">
                  <BadgeCheck className="h-3 w-3" /> Verified
                </Badge>
              ) : (
                <span className="flex flex-wrap items-center gap-2">
                  <Badge tone="amber">Unverified</Badge>
                  {resendState === "sent" ? (
                    <span className="text-xs text-fg-muted">Verification email sent.</span>
                  ) : (
                    <button
                      onClick={resendVerification}
                      disabled={resendState === "sending"}
                      className="text-xs font-medium text-accent hover:underline disabled:opacity-60"
                    >
                      {resendState === "sending" ? "Sending…" : "Resend verification"}
                    </button>
                  )}
                </span>
              )}
            </Row>
            <Row icon={<Phone className="h-4 w-4" />} label="Phone">
              {user.phone || <span className="text-fg-muted">Not set</span>}
            </Row>
            <Row label="Country">{COUNTRY_NAMES[user.country] ?? user.country}</Row>
            <Row label="Account type">{user.isPlatformAdmin ? "Platform admin" : pro ? "Service pro" : "Customer"}</Row>
            <Row label="Member since">{formatDate(user.createdAt)}</Row>
          </dl>
        )}
      </Card>

      <div className="mt-4 flex flex-wrap gap-3">
        <Link href="/dashboard">
          <Button variant="outline" size="sm">
            Dashboard
          </Button>
        </Link>
        {pro && me.paymentsEnabled && (
          <Link href="/wallet">
            <Button variant="outline" size="sm">
              <Wallet className="h-4 w-4" /> Wallet
            </Button>
          </Link>
        )}
        <Link href="/blocked">
          <Button variant="outline" size="sm">
            Blocked people
          </Button>
        </Link>
        <Link href="/delete-account">
          <Button variant="ghost" size="sm" className="text-fg-muted">
            Delete account
          </Button>
        </Link>
      </div>
    </main>
  );
}

function Row({ icon, label, children }: { icon?: React.ReactNode; label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-3">
      <dt className="flex shrink-0 items-center gap-2 text-fg-muted">
        {icon}
        {label}
      </dt>
      <dd className="flex flex-wrap items-center justify-end gap-2 text-right font-medium text-fg">{children}</dd>
    </div>
  );
}
