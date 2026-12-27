// SEO landing pages: `/{category}-in-{city}` (e.g. /plumbers-in-bengaluru).
//
// No generateStaticParams / dynamicParams on purpose. This web app runs on a
// Cloudflare Worker via OpenNext with no incremental cache, so build-time
// prerenders aren't servable and dynamicParams=false would 404 every page in
// prod (same lesson as TransitVault's /routes). Pages render on demand from the
// static data in lib/seo.ts (cheap, no API call); unknown slugs 404.

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, BadgeCheck, ClipboardList, MessageSquareQuote } from "lucide-react";
import { ServiceFaq } from "@/components/ServiceFaq";
import {
  CATEGORIES,
  citiesByCountry,
  getServicePage,
  pageDescription,
  pageSlug,
  pageTitle,
} from "@/lib/seo";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const page = getServicePage(slug);
  if (!page) return {};
  const title = pageTitle(page);
  const description = pageDescription(page);
  return {
    title,
    description,
    alternates: { canonical: `/${slug}` },
    openGraph: { title: `${title} — ProsVault`, description, url: `/${slug}`, type: "website" },
  };
}

const linkBtn =
  "inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium transition-colors";

export default async function ServiceLandingPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const page = getServicePage(slug);
  if (!page) notFound();

  const { category, city } = page;
  const title = pageTitle(page);
  const browseHref = `/pros?country=${city.country}&category=${category.slug}&city=${encodeURIComponent(city.name)}`;
  const postHref = `/post?country=${city.country}&category=${category.slug}`;

  // Internal links: same service in other cities of the same country, and other
  // services in this city.
  const otherCities = citiesByCountry(city.country).filter((c) => c.slug !== city.slug).slice(0, 10);
  const otherCategories = CATEGORIES.filter((c) => c.slug !== category.slug);

  return (
    <main className="mx-auto max-w-4xl px-4 py-12">
      {/* Breadcrumb */}
      <nav className="text-sm text-fg-muted" aria-label="Breadcrumb">
        <Link href="/" className="hover:underline">Home</Link>
        <span className="px-1.5">/</span>
        <Link href="/services" className="hover:underline">Services</Link>
        <span className="px-1.5">/</span>
        <span className="text-fg">{title}</span>
      </nav>

      <h1 className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl">{title}</h1>
      <p className="mt-4 max-w-2xl text-lg text-fg-muted">
        Looking for {category.plural.toLowerCase()} in {city.name}? Post your job on ProsVault for{" "}
        {category.blurb}, get quotes from local pros, then hire the one you like and pay them
        directly. Free for customers and pros. ProsVault takes no cut.
      </p>

      <div className="mt-8 flex flex-col gap-3 sm:flex-row">
        <Link href={postHref} className={`${linkBtn} bg-accent text-accent-fg hover:bg-accent-strong`}>
          Post your job <ArrowRight className="h-4 w-4" />
        </Link>
        <Link href={browseHref} className={`${linkBtn} border border-line bg-card text-fg hover:bg-bg-subtle`}>
          Browse {category.plural.toLowerCase()} in {city.name}
        </Link>
      </div>

      {/* How it works */}
      <section className="mt-14">
        <h2 className="text-2xl font-semibold">How to hire {category.plural.toLowerCase()} in {city.name}</h2>
        <div className="mt-6 grid gap-5 sm:grid-cols-3">
          {[
            { icon: ClipboardList, title: "Post your job", body: `Describe what you need done in ${city.name}. It's free and takes a minute.` },
            { icon: MessageSquareQuote, title: "Get quotes", body: `${category.plural} in ${city.name} send you quotes and messages.` },
            { icon: BadgeCheck, title: "Hire & pay directly", body: "Compare, pick your pro, agree how to pay, and pay them directly." },
          ].map(({ icon: Icon, title: t, body }) => (
            <div key={t} className="rounded-xl border border-line bg-card p-5 shadow-sm">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-accent/10 text-accent-strong">
                <Icon className="h-5 w-5" />
              </div>
              <h3 className="mt-3 font-semibold">{t}</h3>
              <p className="mt-1 text-sm text-fg-muted">{body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Why ProsVault */}
      <section className="mt-12">
        <h2 className="text-2xl font-semibold">Why hire through ProsVault?</h2>
        <ul className="mt-4 space-y-2 text-sm leading-relaxed text-fg-muted">
          <li>• <strong className="text-fg">Free to post.</strong> You only ever pay the pro you hire — never ProsVault.</li>
          <li>• <strong className="text-fg">Know who you hire.</strong> See ID verified badges (an ID check, not a background check), ratings and reviews before you choose.</li>
          <li>• <strong className="text-fg">You stay in control.</strong> Compare quotes and hire on your terms.</li>
          <li>• <strong className="text-fg">No money held.</strong> You pay the pro directly. ProsVault is not involved in the payment.</li>
        </ul>
      </section>

      <ServiceFaq page={page} />

      {/* Internal links */}
      <section className="mt-14 border-t border-line pt-8">
        <h2 className="text-lg font-semibold">{category.plural} in other cities</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          {otherCities.map((c) => (
            <Link
              key={c.slug}
              href={`/${pageSlug(category, c)}`}
              className="rounded-full border border-line bg-card px-3 py-1 text-sm text-fg-muted transition-colors hover:border-accent hover:text-accent-strong"
            >
              {category.plural} in {c.name}
            </Link>
          ))}
        </div>

        <h2 className="mt-8 text-lg font-semibold">Other services in {city.name}</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          {otherCategories.map((cat) => (
            <Link
              key={cat.slug}
              href={`/${pageSlug(cat, city)}`}
              className="rounded-full border border-line bg-card px-3 py-1 text-sm text-fg-muted transition-colors hover:border-accent hover:text-accent-strong"
            >
              {cat.plural} in {city.name}
            </Link>
          ))}
        </div>
      </section>
    </main>
  );
}
