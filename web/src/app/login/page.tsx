"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { api, errorMessage, tokens } from "@/lib/api";
import { useAuth } from "@/lib/session";
import { Alert, Button, Card, Field, Input } from "@/components/ui";

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const { refresh } = useAuth();
  const next = params.get("next") || "/dashboard";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    setBusy(true);
    try {
      const r = await api.login({ email, password });
      tokens.set(r.accessToken, r.refreshToken);
      await refresh();
      router.push(next);
    } catch (e) {
      setErr(errorMessage(e));
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-md px-4 py-12">
      <h1 className="mb-6 text-2xl font-semibold">Log in</h1>
      <Card>
        <form onSubmit={submit}>
          {err && (
            <div className="mb-4">
              <Alert>{err}</Alert>
            </div>
          )}
          <Field label="Email" htmlFor="email">
            <Input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </Field>
          <Field label="Password" htmlFor="password">
            <Input id="password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </Field>
          <Button type="submit" loading={busy} className="w-full">
            Log in
          </Button>
          <p className="mt-3 text-xs text-fg-muted">
            By logging in you agree to the <Link href="/terms" className="underline">Terms</Link> and{" "}
            <Link href="/community-rules" className="underline">Community rules</Link>.
          </p>
        </form>
      </Card>
      <div className="mt-4 flex justify-between text-sm text-fg-muted">
        <Link href="/signup" className="hover:text-fg">
          Create an account
        </Link>
        <Link href="/forgot" className="hover:text-fg">
          Forgot password?
        </Link>
      </div>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
