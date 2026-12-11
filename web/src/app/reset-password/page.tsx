"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { api, errorMessage } from "@/lib/api";
import { Alert, Button, Card, Field, Input } from "@/components/ui";

function ResetForm() {
  const token = useSearchParams().get("token") ?? "";
  const [password, setPassword] = useState("");
  const [done, setDone] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    if (password.length < 10) return setErr("Password must be at least 10 characters.");
    setBusy(true);
    try {
      await api.confirmReset(token, password);
      setDone(true);
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-md px-4 py-12">
      <h1 className="mb-6 text-2xl font-semibold">Choose a new password</h1>
      <Card>
        {!token ? (
          <Alert>This reset link is missing its token. Request a new one.</Alert>
        ) : done ? (
          <Alert tone="success">
            Password updated. You can now <Link href="/login" className="font-medium underline">log in</Link>.
          </Alert>
        ) : (
          <form onSubmit={submit}>
            {err && (
              <div className="mb-4">
                <Alert>{err}</Alert>
              </div>
            )}
            <Field label="New password" htmlFor="password" hint="At least 10 characters.">
              <Input id="password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
            </Field>
            <Button type="submit" loading={busy} className="w-full">
              Update password
            </Button>
          </form>
        )}
      </Card>
    </main>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense>
      <ResetForm />
    </Suspense>
  );
}
