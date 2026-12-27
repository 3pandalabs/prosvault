"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowRight, BadgeCheck, Briefcase, ClipboardList, MessageSquareQuote } from "lucide-react";
import { api, type Category, type Country } from "@/lib/api";
import { TERMS } from "@/lib/terms";
import { Button, Card, Select, Spinner } from "@/components/ui";

export default function Home() {
  const router = useRouter();
  const [country, setCountry] = useState<Country>("IN");
  const [q, setQ] = useState("");
  const [cats, setCats] = useState<Category[] | null>(null);

  useEffect(() => {
    api
      .categories()
      .then((r) => setCats(r.categories))
      .catch(() => setCats([]));
  }, []);

  function search(e: React.FormEvent) {
    e.preventDefault();
    const params = new URLSearchParams({ country });
    if (q.trim()) params.set("q", q.trim());
    router.push(`/post?${params.toString()}`);
  }

  return (
    <main>
      {/* Hero */}
      <section className="bg-gradient-to-b from-accent/8 to-transparent">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:py-24">
          <div className="mx-auto max-w-2xl text-center">
            <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">Hire trusted local pros</h1>
            <p className="mt-4 text-lg text-fg-muted">
              Tell us what you need done — from a plumber to a CA to a web developer. Get quotes from local pros, then
              hire the one you like.
            </p>
            <p className="mt-3 font-medium text-accent-strong">{TERMS.free}</p>

            <form onSubmit={search} className="mx-auto mt-8 flex max-w-xl flex-col gap-2 sm:flex-row">
              <div className="w-full shrink-0 sm:w-32">
                <Select value={country} onChange={(e) => setCountry(e.target.value as Country)} aria-label="Country">
                  <option value="IN">🇮🇳 India</option>
                  <option value="US">🇺🇸 USA</option>
                </Select>
              </div>
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="What do you need done?"
                className="w-full rounded-lg border border-line bg-card px-3 py-2.5 text-sm outline-none focus:border-accent focus:ring-2 focus:ring-accent/20"
              />
              <Button type="submit" className="shrink-0">
                Get quotes <ArrowRight className="h-4 w-4" />
              </Button>
            </form>
            <p className="mt-3 text-sm text-fg-muted">
              Or <Link href="/pros" className="font-medium text-accent-strong hover:underline">browse pros</Link> near you.
            </p>
          </div>
        </div>
      </section>

      {/* How it works */}
      <section id="how" className="mx-auto max-w-6xl px-4 py-14">
        <h2 className="text-center text-2xl font-semibold">How ProsVault works</h2>
        <div className="mt-8 grid gap-5 sm:grid-cols-3">
          {[
            { icon: ClipboardList, title: "Post your job", body: "Describe what you need and where. Takes a minute and it's free." },
            { icon: MessageSquareQuote, title: "Get quotes", body: "Local pros who do that work send you quotes and messages." },
            { icon: BadgeCheck, title: "Hire & pay directly", body: "Compare, pick your pro, and pay them directly. ProsVault takes no cut." },
          ].map(({ icon: Icon, title, body }) => (
            <Card key={title}>
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-accent/10 text-accent-strong">
                <Icon className="h-5 w-5" />
              </div>
              <h3 className="mt-3 font-semibold">{title}</h3>
              <p className="mt-1 text-sm text-fg-muted">{body}</p>
            </Card>
          ))}
        </div>
      </section>

      {/* Categories */}
      <section className="mx-auto max-w-6xl px-4 py-6">
        <h2 className="text-2xl font-semibold">Popular services</h2>
        {cats === null ? (
          <Spinner />
        ) : (
          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {cats.map((c) => (
              <Link
                key={c.id}
                href={`/post?category=${c.slug}`}
                className="rounded-lg border border-line bg-card px-4 py-3 text-sm font-medium transition-colors hover:border-accent hover:bg-accent/5"
              >
                {c.name}
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* Pro CTA */}
      <section className="mx-auto mt-14 max-w-6xl px-4">
        <div className="flex flex-col items-center justify-between gap-4 rounded-2xl bg-accent px-6 py-10 text-accent-fg sm:flex-row">
          <div className="flex items-center gap-4">
            <Briefcase className="h-10 w-10 shrink-0" />
            <div>
              <h2 className="text-xl font-semibold">Are you a pro?</h2>
              <p className="text-sm text-accent-fg/90">Get matched with local customers looking for your services. Individuals are welcome, no company needed. Free to join, no lead fees, and customers pay you directly.</p>
            </div>
          </div>
          <Button variant="outline" className="shrink-0 border-white/40 bg-white/10 text-white hover:bg-white/20" onClick={() => (window.location.href = "/pro/onboard")}>
            Offer your services
          </Button>
        </div>
      </section>
    </main>
  );
}
