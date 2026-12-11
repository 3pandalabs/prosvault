"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { Alert, Card, Spinner } from "@/components/ui";

function Verify() {
  const token = useSearchParams().get("token") ?? "";
  const [state, setState] = useState<"loading" | "ok" | "fail">("loading");

  useEffect(() => {
    if (!token) {
      setState("fail");
      return;
    }
    api
      .verifyEmail(token)
      .then(() => setState("ok"))
      .catch(() => setState("fail"));
  }, [token]);

  return (
    <main className="mx-auto max-w-md px-4 py-12">
      <h1 className="mb-6 text-2xl font-semibold">Email verification</h1>
      <Card>
        {state === "loading" && <Spinner />}
        {state === "ok" && (
          <Alert tone="success">
            Your email is verified. <Link href="/dashboard" className="font-medium underline">Go to your dashboard</Link>.
          </Alert>
        )}
        {state === "fail" && <Alert>This verification link is invalid or has expired. Sign in and resend it from the post-a-job page.</Alert>}
      </Card>
    </main>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense>
      <Verify />
    </Suspense>
  );
}
