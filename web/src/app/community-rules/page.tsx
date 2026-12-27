import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Community rules",
  description: "What isn't allowed on ProsVault, how to report or block someone, and what we do about it.",
  alternates: { canonical: "/community-rules" },
};

export default function CommunityRulesPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-12">
      <h1 className="text-3xl font-semibold">Community rules</h1>
      <p className="mt-2 text-sm text-fg-muted">Last updated: December 2026</p>
      <div className="mt-8 space-y-8 text-sm leading-relaxed text-fg">
        <section className="space-y-3">
          <p>
            These rules cover everything you post on ProsVault: profiles, photos, jobs, quotes, bookings, reviews and messages. They are
            part of our <Link href="/terms" className="underline">Terms</Link>. You must be 18 or older to have an account.
          </p>
        </section>
        <section className="space-y-3">
          <h2 className="text-xl font-semibold">What isn&apos;t allowed</h2>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>Scams, fake jobs, fake quotes or fake reviews, or pretending to be someone else.</li>
            <li>Claiming a licence, insurance or qualification you don&apos;t have.</li>
            <li>Harassment, threats, bullying, or sharing someone&apos;s private information.</li>
            <li>Hate or discrimination based on race, religion, caste, ethnicity, nationality, sex, gender, sexual orientation, disability or age.</li>
            <li>Sexual content or services, and anything that sexualises or endangers children. We report child abuse material to the authorities.</li>
            <li>Violence, self-harm, or encouraging either.</li>
            <li>Illegal goods or services, including drugs and weapons.</li>
            <li>Spam, malware, or messages that have nothing to do with a job.</li>
            <li>Asking for passwords, one-time codes or card details.</li>
          </ul>
        </section>
        <section className="space-y-3">
          <h2 className="text-xl font-semibold">Report or block</h2>
          <p>
            Tap <strong>Report</strong> on a pro profile, review, quote, job, booking or message. Tap <strong>Block</strong> to stop
            someone contacting you: you won&apos;t be able to message each other or be matched again. You can undo a block in{" "}
            <Link href="/blocked" className="underline">Profile → Blocked people</Link>. We don&apos;t tell the other person who
            reported or blocked them.
          </p>
          <p>If you are in danger, call your local emergency number first.</p>
        </section>
        <section className="space-y-3">
          <h2 className="text-xl font-semibold">What we do</h2>
          <p>
            Our team reads every report. We may remove the content, suspend the account, or take no action if the rules weren&apos;t
            broken. We keep a copy of reported content so we can review it. If you think we got it wrong, email{" "}
            <a href="mailto:3pandas@3pandalabs.com" className="underline">3pandas@3pandalabs.com</a>.
          </p>
        </section>
      </div>
    </main>
  );
}
