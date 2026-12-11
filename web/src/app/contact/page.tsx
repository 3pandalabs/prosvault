"use client";

import { useState } from "react";
import { api, errorMessage } from "@/lib/api";
import { Alert, Button, Card, Field, Input, Textarea } from "@/components/ui";

export default function ContactPage() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    setBusy(true);
    try {
      await api.contact({ name, email, message });
      setSent(true);
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-md px-4 py-12">
      <h1 className="mb-6 text-2xl font-semibold">Contact us</h1>
      <Card>
        {sent ? (
          <Alert tone="success">Thanks — we&apos;ve got your message and will reply to {email}.</Alert>
        ) : (
          <form onSubmit={submit}>
            {err && <div className="mb-4"><Alert>{err}</Alert></div>}
            <Field label="Your name" htmlFor="name">
              <Input id="name" value={name} onChange={(e) => setName(e.target.value)} required />
            </Field>
            <Field label="Email" htmlFor="email">
              <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            </Field>
            <Field label="Message" htmlFor="msg">
              <Textarea id="msg" rows={5} value={message} onChange={(e) => setMessage(e.target.value)} required maxLength={5000} />
            </Field>
            <Button type="submit" loading={busy} className="w-full">
              Send
            </Button>
          </form>
        )}
      </Card>
    </main>
  );
}
