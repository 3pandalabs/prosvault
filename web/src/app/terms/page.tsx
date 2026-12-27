import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Terms of Service",
  description: "The terms for using ProsVault — an intermediary marketplace connecting customers with independent local pros.",
  alternates: { canonical: "/terms" },
};

const UPDATED = "December 2026";

export default function TermsPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-12">
      <h1 className="text-3xl font-semibold">Terms of Service</h1>
      <p className="mt-2 text-sm text-fg-muted">Last updated: {UPDATED}</p>

      <p className="mt-6 rounded-lg border border-line bg-bg-subtle px-4 py-3 text-sm italic text-fg-muted">
        This is a template. Have it reviewed by a lawyer before launch — ProsVault operates in both India and the US,
        and the liability, consumer-protection and governing-law clauses differ between them.
      </p>

      <div className="prose-sm mt-8 space-y-8 text-sm leading-relaxed text-fg">
        <section className="space-y-3">
          <h2 className="text-xl font-semibold">1. What ProsVault is</h2>
          <p>
            ProsVault is operated by 3PandaLabs LLC, USA (&ldquo;3PandaLabs&rdquo;, &ldquo;we&rdquo;, &ldquo;us&rdquo;).
            ProsVault is an <strong>intermediary marketplace</strong> that connects customers who need a service with
            independent professionals (&ldquo;pros&rdquo;). We provide the platform where customers post job requests and
            pros respond with quotes. A pro can be an individual or a business. We are not a party to the job, to the agreement between a customer and a pro, or to the payment for it.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-xl font-semibold">2. We don&apos;t employ or guarantee pros</h2>
          <p>
            Pros on ProsVault are <strong>independent contractors</strong>, not our employees or agents. We do not vet
            pros beyond an optional ID check that some pros choose to complete. &ldquo;ID verified&rdquo; or
            &ldquo;verified&rdquo; means only that we checked an identity document. <strong>It is not a background
            check</strong>, and it is not a guarantee of skill, licensing, insurance, or the quality or safety of their
            work. You are responsible for satisfying yourself that a pro is suitable before hiring them.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-xl font-semibold">3. Payments are direct between you and the pro</h2>
          <p>
            <strong>ProsVault is not involved in the payment for a job and holds no money.</strong> Customers and pros
            agree on the price, scope and way to pay between themselves, and the customer pays the pro directly. We do
            not collect or show payment details for jobs.
          </p>
          <p>
            We offer no guarantee and no refunds of job payments, and we do not collect payment or settle payment
            disputes. To stay safe, pay after the work is done and avoid large upfront deposits. Transfers such as Zelle
            or UPI usually cannot be reversed.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-xl font-semibold">4. ProsVault is free right now</h2>
          <p>
            Using ProsVault is currently free for customers and pros. We charge no lead fees and take no cut of the job.
            If we introduce paid features in future, we will show the price before any charge, and separate terms for
            purchases and refunds will apply. Any lead credits already on an account have no cash value and are not
            transferable.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-xl font-semibold">5. Your account and acceptable use</h2>
          <ul className="list-disc space-y-1 pl-5">
            <li>You must give accurate information and keep your login secure.</li>
            <li>You must be legally able to enter contracts in your country.</li>
            <li>Don&apos;t post unlawful, fraudulent, misleading, infringing or abusive content.</li>
            <li>Don&apos;t misrepresent your identity, qualifications or licensing.</li>
            <li>Don&apos;t use the platform to spam, scrape, or get around safety features.</li>
            <li>We may suspend or remove accounts that break these terms.</li>
          </ul>
        </section>

        <section className="space-y-3">
          <h2 className="text-xl font-semibold">6. Reviews and content</h2>
          <p>
            Reviews should be honest and based on real experiences. You keep ownership of content you post but grant us a
            licence to display it on the platform. We may remove content that breaches these terms.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-xl font-semibold">7. Disclaimers and limitation of liability</h2>
          <p>
            The platform is provided &ldquo;as is&rdquo; without warranties of any kind. We do not warrant that pros will
            perform satisfactorily or that the platform will be uninterrupted or error-free. To the fullest extent
            permitted by law, 3PandaLabs is not liable for the acts, omissions, work or conduct of any customer or pro,
            or for any indirect, incidental or consequential losses. Nothing in these terms limits liability that cannot
            be limited under applicable law.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-xl font-semibold">8. Account deletion</h2>
          <p>
            You can delete your account at any time from{" "}
            <Link href="/delete-account" className="font-medium text-accent hover:underline">
              Delete account
            </Link>
            . See our{" "}
            <Link href="/privacy" className="font-medium text-accent hover:underline">
              Privacy Policy
            </Link>{" "}
            for what happens to your data.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-xl font-semibold">9. Governing law</h2>
          <p>
            These terms are governed by the laws applicable to where the service is provided: for users in India, the
            laws of India; for users in the United States, the laws of the State in which 3PandaLabs LLC is registered.
            The specific governing-law and dispute-resolution clauses are subject to legal review before launch.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-xl font-semibold">10. Contact</h2>
          <p>
            Questions about these terms? Reach us through the{" "}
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
