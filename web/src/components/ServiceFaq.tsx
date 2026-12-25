// Visible FAQ + FAQPage JSON-LD for a service landing page. Server component:
// the <script type="application/ld+json"> is emitted into the SSR'd HTML so
// search engines pick up the structured data.

import type { ServicePage } from "@/lib/seo";
import { payPhrase } from "@/lib/seo";

function faqs(p: ServicePage): { q: string; a: string }[] {
  const pros = p.category.plural.toLowerCase();
  const city = p.city.name;
  return [
    {
      q: `How do I find ${pros} in ${city}?`,
      a: `Post what you need done on ProsVault — it's free and takes a minute. ${p.category.plural} in ${city} who do that work get your request as a lead and send you quotes. You compare them and pick the one you like.`,
    },
    {
      q: `How much does it cost to hire ${pros} in ${city}?`,
      a: `Posting a job and getting quotes is free for customers. Each pro sets their own price, so you can compare quotes before you hire. When you hire, you ${payPhrase(p.city.country)} — ProsVault never takes a cut of the job.`,
    },
    {
      q: `Are the ${pros} on ProsVault verified?`,
      a: `Pros can complete identity verification (KYC) and earn a verified badge, and every pro builds up ratings and reviews from past customers. You can see all of this before you choose who to hire.`,
    },
    {
      q: `How quickly will I get quotes?`,
      a: `As soon as you post, matching ${pros} in ${city} are notified and can respond. Most requests start getting quotes and messages shortly after they go live.`,
    },
  ];
}

export function ServiceFaq({ page }: { page: ServicePage }) {
  const items = faqs(page);
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((f) => ({
      "@type": "Question",
      name: f.q,
      acceptedAnswer: { "@type": "Answer", text: f.a },
    })),
  };
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <section className="mt-12">
        <h2 className="text-2xl font-semibold">Frequently asked questions</h2>
        <dl className="mt-6 space-y-6">
          {items.map((f) => (
            <div key={f.q}>
              <dt className="font-medium text-fg">{f.q}</dt>
              <dd className="mt-1 text-sm leading-relaxed text-fg-muted">{f.a}</dd>
            </div>
          ))}
        </dl>
      </section>
    </>
  );
}
