import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description: "What data ProsVault collects, why, how long we keep it, and how to delete your account.",
  alternates: { canonical: "/privacy" },
};

const UPDATED = "December 2026";

export default function PrivacyPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-12">
      <h1 className="text-3xl font-semibold">Privacy Policy</h1>
      <p className="mt-2 text-sm text-fg-muted">Last updated: {UPDATED}</p>

      <div className="prose-sm mt-8 space-y-8 text-sm leading-relaxed text-fg">
        <section className="space-y-3">
          <h2 className="text-xl font-semibold">1. Who we are and what ProsVault is</h2>
          <p>
            ProsVault is operated by 3PandaLabs LLC, USA (&ldquo;3PandaLabs&rdquo;, &ldquo;we&rdquo;, &ldquo;us&rdquo;).
            ProsVault is a <strong>listing and intermediary marketplace</strong> that connects customers who need a
            local service with independent professionals (&ldquo;pros&rdquo;) in India and the United States. We help
            you find each other and exchange details; the actual service, and the payment for it, is arranged directly
            between you and the pro.
          </p>
          <p>
            Crucially, <strong>ProsVault does not handle the payment for the service itself</strong>. When a customer
            hires a pro, the two of them agree how to pay and the customer pays the pro directly. We never hold that money and
            we do not collect payment details for jobs.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-xl font-semibold">2. What we collect</h2>
          <ul className="list-disc space-y-1 pl-5">
            <li><strong>Account details:</strong> your email address, display name, mobile number and country.</li>
            <li><strong>Your password,</strong> stored only as a one-way hash — we can&apos;t read it.</li>
            <li>
              <strong>Job requests:</strong> what you need done, the description, your city/area, budget, timing and any
              photos you attach.
            </li>
            <li>
              <strong>Contact information</strong> shared between a customer and a pro once a lead is unlocked (your name
              and phone number).
            </li>
            <li>
              <strong>Pro profiles:</strong> your name or business name, bio, service categories, service areas,
              portfolio photos, ratings and reviews.
            </li>
            <li>
              <strong>Optional identity (KYC) documents</strong> if a pro chooses to have their ID checked.
            </li>
            <li>
              <strong>Messages</strong> you send through the in-app chat.
            </li>
            <li>
              <strong>Technical data:</strong> basic logs and privacy-friendly analytics (pages viewed, approximate
              region, device type) to keep the service running and secure.
            </li>
          </ul>
        </section>

        <section className="space-y-3">
          <h2 className="text-xl font-semibold">3. What we don&apos;t collect</h2>
          <p>
            We do <strong>not</strong> collect payment details for jobs: no bank account numbers, card details, UPI IDs or
            payment app handles. That money moves directly between the customer and the pro. If we ever enable paid
            features for pros, any payment-gateway data would be handled by that gateway, not stored by us.
          </p>
          <p>
            Until December 2026, pros could choose to save a UPI ID or payment app handle on their profile. We have
            deleted those saved values and no longer ask for them. Copies may remain in our backups for a limited time.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-xl font-semibold">4. Why we use your data</h2>
          <ul className="list-disc space-y-1 pl-5">
            <li>To create and secure your account.</li>
            <li>To match job requests with relevant pros and show leads.</li>
            <li>To let a customer and a pro contact each other and agree on the work.</li>
            <li>To display pro profiles, ratings and reviews.</li>
            <li>To send service emails (verification, password reset, notifications).</li>
            <li>To prevent fraud and abuse, and to meet our legal obligations.</li>
          </ul>
        </section>

        <section className="space-y-3">
          <h2 className="text-xl font-semibold">5. Cookies and analytics</h2>
          <p>
            We use a small number of strictly necessary cookies / local storage to keep you signed in. We do not sell
            your personal data.
          </p>
          <p>
            <strong>Visit counts, in total only:</strong> we count visits to this site ourselves — the day, the first
            section of the page, the referring site (for example a link from Instagram), the link&apos;s campaign tags,
            approximate country and device type. We do not store your IP address, user agent, full URL or anything that
            identifies you, we set no cookies for it, and we keep no record of any one visitor. Add{" "}
            <code>?nocount=1</code> to any page URL to stop counting in your browser.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-xl font-semibold">6. How long we keep it</h2>
          <p>
            We keep your account data while your account is active. When you delete your account (see below) we remove
            your profile and anonymise your contact details promptly. Some records (for example reviews, or data we must
            keep for legal, tax or fraud-prevention reasons) may be retained in anonymised or minimal form.
          </p>
          <p>
            If you report someone, we keep the report and a copy of what was reported, and the people reviewing it can see both
            accounts. We don&apos;t tell the other person who reported them. If you share your exact location to find nearby pros, we
            keep it with that job or pro profile and never show it to other users. We erase it when you delete your account.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-xl font-semibold">7. Deleting your account and your rights</h2>
          <p>
            You can delete your account at any time from{" "}
            <Link href="/delete-account" className="font-medium text-accent hover:underline">
              Delete account
            </Link>
            . Deleting your account removes your profile and anonymises your email and contact details so the email can
            be used to register again later. Depending on where you live, you may also have rights to access, correct or
            export your data — contact us to exercise them.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-xl font-semibold">8. Contact</h2>
          <p>
            Questions about this policy? Reach us through the{" "}
            <Link href="/contact" className="font-medium text-accent hover:underline">
              contact page
            </Link>{" "}
            or at <a href="mailto:3pandas@3pandalabs.com" className="font-medium text-accent hover:underline">3pandas@3pandalabs.com</a>.
          </p>
        </section>
      </div>
    </main>
  );
}
