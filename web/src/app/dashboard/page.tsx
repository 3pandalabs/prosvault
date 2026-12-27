"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Briefcase, CalendarClock, Inbox, MessageCircle, PlusCircle, Receipt, ShieldCheck, Wallet, Zap } from "lucide-react";
import { api, type ServiceRequest } from "@/lib/api";
import { useAuth } from "@/lib/session";
import { Badge, Button, Card, Spinner } from "@/components/ui";

const STATUS_TONE: Record<string, "neutral" | "accent" | "green" | "amber"> = {
  open: "accent",
  matched: "green",
  closed: "neutral",
  expired: "amber",
};

export default function DashboardPage() {
  const { me, loading } = useAuth();
  const router = useRouter();
  const [requests, setRequests] = useState<ServiceRequest[] | null>(null);

  useEffect(() => {
    if (!loading && !me) router.replace("/login?next=/dashboard");
  }, [loading, me, router]);

  useEffect(() => {
    if (me) api.myRequests().then((r) => setRequests(r.requests)).catch(() => setRequests([]));
  }, [me]);

  if (loading || !me) return <Spinner />;

  return (
    <main className="mx-auto max-w-5xl px-4 py-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Dashboard</h1>
        <div className="flex flex-wrap gap-2">
          <Link href="/dashboard/messages">
            <Button variant="outline">
              <MessageCircle className="h-4 w-4" /> Messages
            </Button>
          </Link>
          <Link href="/dashboard/bookings">
            <Button variant="outline">
              <CalendarClock className="h-4 w-4" /> Bookings
            </Button>
          </Link>
          <Link href="/post">
            <Button>
              <PlusCircle className="h-4 w-4" /> Post a job
            </Button>
          </Link>
        </div>
      </div>

      {/* Pro area */}
      <section className="mt-6">
        {me.pro ? (
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Briefcase className="h-5 w-5 text-accent-strong" />
                <span className="font-medium">Your pro account</span>
                <Badge tone={me.pro.status === "active" ? "green" : "amber"}>{me.pro.status}</Badge>
              </div>
              <div className="flex flex-wrap gap-2">
                <Link href="/dashboard/leads">
                  <Button variant="outline" size="sm">
                    <Inbox className="h-4 w-4" /> Leads
                  </Button>
                </Link>
                <Link href="/dashboard/quotes">
                  <Button variant="outline" size="sm">
                    <Receipt className="h-4 w-4" /> My quotes
                  </Button>
                </Link>
                <Link href="/dashboard/auto-quote">
                  <Button variant="outline" size="sm">
                    <Zap className="h-4 w-4" /> Auto-quote
                  </Button>
                </Link>
                <Link href="/dashboard/availability">
                  <Button variant="outline" size="sm">
                    <CalendarClock className="h-4 w-4" /> Availability
                  </Button>
                </Link>
                <Link href="/pro/verify">
                  <Button variant="outline" size="sm">
                    <ShieldCheck className="h-4 w-4" /> Get verified
                  </Button>
                </Link>
                {me.paymentsEnabled && (
                  <Link href="/wallet">
                    <Button variant="outline" size="sm">
                      <Wallet className="h-4 w-4" /> Wallet
                    </Button>
                  </Link>
                )}
              </div>
            </div>
          </Card>
        ) : (
          <Card className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-semibold">Offer your services</h2>
              <p className="text-sm text-fg-muted">Create a pro profile and get matched with local customers. Individuals are welcome, no company needed. Free, and customers pay you directly.</p>
            </div>
            <Link href="/pro/onboard">
              <Button>Become a pro</Button>
            </Link>
          </Card>
        )}
      </section>

      {/* Customer jobs */}
      <section className="mt-8">
        <h2 className="mb-3 text-lg font-semibold">My jobs</h2>
        {requests === null ? (
          <Spinner />
        ) : requests.length === 0 ? (
          <Card className="text-center text-fg-muted">
            You haven&apos;t posted any jobs yet.{" "}
            <Link href="/post" className="font-medium text-accent-strong hover:underline">
              Post your first job
            </Link>
            .
          </Card>
        ) : (
          <div className="space-y-3">
            {requests.map((r) => (
              <Link key={r.id} href={`/dashboard/requests/${r.id}`}>
                <Card className="flex items-center justify-between gap-3 transition-colors hover:border-accent">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-medium">{r.title}</span>
                      <Badge tone={STATUS_TONE[r.status] ?? "neutral"}>{r.status}</Badge>
                    </div>
                    <p className="mt-1 text-sm text-fg-muted">
                      {r.city} · posted {new Date(r.createdAt).toLocaleDateString()}
                    </p>
                  </div>
                  <Badge tone="accent">{r.quoteCount ?? 0} quotes</Badge>
                </Card>
              </Link>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
