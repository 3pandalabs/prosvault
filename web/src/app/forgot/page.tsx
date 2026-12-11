"use client";

import Link from "next/link";
import { useState } from "react";
import { api } from "@/lib/api";
import { Alert, Button, Card, Field, Input } from "@/components/ui";

export default function ForgotPage() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    await api.requestReset(email).catch(() => {});
    setSent(true);
    setBusy(false);
  }

  return (
    <main className="mx-auto max-w-md px-4 py-12">
      <h1 className="mb-6 text-2xl font-semibold">Reset your password</h1>
      <Card>
        {sent ? (
          <Alert tone="success">If an account exists for {email}, a reset link is on its way. Check your inbox.</Alert>
        ) : (
          <form onSubmit={submit}>
            <Field label="Email" htmlFor="email">
              <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            </Field>
            <Button type="submit" loading={busy} className="w-full">
              Send reset link
            </Button>
          </form>
        )}
      </Card>
      <p className="mt-4 text-center text-sm text-fg-muted">
        <Link href="/login" className="hover:text-fg">
          Back to log in
        </Link>
      </p>
    </main>
  );
}
