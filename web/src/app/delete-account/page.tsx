"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { deleteAccount } from "@/lib/accountApi";
import { errorMessage, tokens } from "@/lib/api";
import { useAuth } from "@/lib/session";
import { Alert, Button, Card } from "@/components/ui";

export default function DeleteAccountPage() {
  const { me, loading, signOut } = useAuth();
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function doDelete() {
    setErr("");
    setBusy(true);
    try {
      await deleteAccount();
      // Drop any local tokens (and let the app know we signed out), then go home.
      try {
        await signOut();
      } catch {
        tokens.clear();
      }
      router.replace("/?deleted=1");
    } catch (e) {
      setErr(errorMessage(e));
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-md px-4 py-12">
      <h1 className="mb-6 text-2xl font-semibold">Delete your account</h1>
      <Card>
        {loading ? (
          <p className="text-sm text-fg-muted">Loading…</p>
        ) : !me ? (
          <div className="space-y-4">
            <p className="text-sm text-fg-muted">Log in, then tap &ldquo;Delete my account&rdquo; and confirm. It happens straight away.</p>
            <Link href="/login?next=/delete-account">
              <Button className="w-full">Log in</Button>
            </Link>
          </div>
        ) : (
          <div className="space-y-4">
            {err && <Alert>{err}</Alert>}
            <p className="text-sm text-fg-muted">
              This permanently closes the account for <span className="font-medium text-fg">{me.user.email}</span>.
              This can&apos;t be undone. You&apos;ll need to sign up again if you change your mind.
            </p>
            {!confirming ? (
              <Button variant="danger" className="w-full" onClick={() => setConfirming(true)}>
                Delete my account
              </Button>
            ) : (
              <div className="space-y-3">
                <Alert>Are you sure? This is permanent.</Alert>
                <div className="flex gap-3">
                  <Button variant="danger" className="flex-1" loading={busy} onClick={doDelete}>
                    Yes, delete it
                  </Button>
                  <Button variant="outline" className="flex-1" disabled={busy} onClick={() => setConfirming(false)}>
                    Cancel
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </Card>
      <div className="mt-6 space-y-3 text-sm text-fg-muted">
        <p>
          This page is for <strong className="text-fg">ProsVault by 3PandaLabs</strong>, on the web and in the Android app. In the app,
          go to Profile → Delete account.
        </p>
        <p>
          <strong className="text-fg">What we delete:</strong>{" "}your name, email, phone number and password, your pro profile, your
          photos and ID document, the text of your jobs, quotes and messages, your bookings&apos; contact details, saved pros and
          blocks. Open jobs, quotes and bookings are cancelled.
        </p>
        <p>
          <strong className="text-fg">What we keep, without your name:</strong>{" "}reviews you wrote and quote prices. If someone
          reported you or you reported someone, we keep that report and the reported text to prevent fraud and abuse. Copies in our
          backups stay until those backups expire.
        </p>
        <p>
          Can&apos;t log in? Email{" "}
          <a href="mailto:3pandas@3pandalabs.com?subject=Delete%20my%20ProsVault%20account" className="underline">
            3pandas@3pandalabs.com
          </a>{" "}
          from your account&apos;s address and ask us to delete it.
        </p>
      </div>
    </main>
  );
}
