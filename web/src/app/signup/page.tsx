"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, type Country, errorMessage, tokens } from "@/lib/api";
import { dialCode } from "@/lib/format";
import { useAuth } from "@/lib/session";
import { Turnstile, turnstileEnabled } from "@/components/Turnstile";
import { Alert, Button, Card, Field, Input, Select } from "@/components/ui";

export default function SignupPage() {
  const router = useRouter();
  const { refresh } = useAuth();
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [country, setCountry] = useState<Country>("IN");
  const [phone, setPhone] = useState("");
  const [token, setToken] = useState("");
  const [referralCode, setReferralCode] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  // Prefill the invite code from ?ref=CODE (client-only; avoids a Suspense boundary).
  useEffect(() => {
    const ref = new URLSearchParams(window.location.search).get("ref");
    if (ref) setReferralCode(ref.trim().toUpperCase().slice(0, 32));
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    const digits = phone.replace(/\D/g, "");
    if (country === "IN" && !/^[6-9]\d{9}$/.test(digits)) return setErr("Enter a valid 10-digit Indian mobile number.");
    if (country === "US" && !/^\d{10}$/.test(digits)) return setErr("Enter a valid 10-digit US phone number.");
    if (password.length < 10) return setErr("Password must be at least 10 characters.");
    if (!agreed) return setErr("Tick the box to confirm your age and agree to the terms.");
    setBusy(true);
    try {
      const r = await api.signup({
        displayName,
        email,
        password,
        country,
        phone: `${dialCode(country)}${digits}`,
        acceptedTerms: true,
        turnstileToken: token || undefined,
        referralCode: referralCode.trim() || undefined,
      });
      tokens.set(r.accessToken, r.refreshToken);
      await refresh();
      router.push("/dashboard");
    } catch (e) {
      setErr(errorMessage(e));
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-md px-4 py-12">
      <h1 className="mb-2 text-2xl font-semibold">Create your account</h1>
      <p className="mb-6 text-sm text-fg-muted">Post jobs or offer your services — one account does both.</p>
      <Card>
        <form onSubmit={submit}>
          {err && (
            <div className="mb-4">
              <Alert>{err}</Alert>
            </div>
          )}
          <Field label="Your name" htmlFor="name">
            <Input id="name" value={displayName} onChange={(e) => setDisplayName(e.target.value)} required maxLength={120} />
          </Field>
          <Field label="Email" htmlFor="email">
            <Input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </Field>
          <Field label="Password" htmlFor="password" hint="At least 10 characters.">
            <Input id="password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </Field>
          <Field label="Country" htmlFor="country">
            <Select id="country" value={country} onChange={(e) => setCountry(e.target.value as Country)}>
              <option value="IN">India</option>
              <option value="US">USA</option>
            </Select>
          </Field>
          <Field label="Mobile number" htmlFor="phone">
            <div className="flex items-center gap-2">
              <span className="rounded-lg border border-line bg-bg-subtle px-3 py-2.5 text-sm text-fg-muted">{dialCode(country)}</span>
              <Input id="phone" inputMode="numeric" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="10-digit number" required />
            </div>
          </Field>
          <Field label="Invite code" htmlFor="ref" hint="Optional. Use it if someone invited you.">
            <Input id="ref" value={referralCode} onChange={(e) => setReferralCode(e.target.value.toUpperCase())} maxLength={32} placeholder="e.g. ABCD2345" />
          </Field>
          <label className="mb-4 flex items-start gap-2 text-sm text-fg-muted">
            <input type="checkbox" className="mt-1" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} required />
            <span>
              I am 18 or older, and I agree to the{" "}
              <Link href="/terms" className="underline">Terms</Link>, the{" "}
              <Link href="/community-rules" className="underline">Community rules</Link> and the{" "}
              <Link href="/privacy" className="underline">Privacy Policy</Link>.
            </span>
          </label>
          {turnstileEnabled && <Turnstile action="signup" onToken={setToken} />}
          <Button type="submit" loading={busy} className="mt-2 w-full">
            Create account
          </Button>
        </form>
      </Card>
      <p className="mt-4 text-center text-sm text-fg-muted">
        Already have an account?{" "}
        <Link href="/login" className="font-medium text-accent-strong hover:underline">
          Log in
        </Link>
      </p>
    </main>
  );
}
