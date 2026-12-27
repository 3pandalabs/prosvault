import Link from "next/link";
import { FollowUs } from "@/components/FollowUs";

// Sitewide footer (root layout, so every page). Same layout as the other
// 3PandaLabs apps: links left and social right, then the company line, then the
// tagline. The company line and tagline are copied verbatim from 3pandalabs/brand
// footer/ -- do not reword them. The link to 3pandalabs.com lives in the header's
// attribution tag, not here.
const LINKS = [
  { href: "/services", label: "Browse services" },
  { href: "/privacy", label: "Privacy" },
  { href: "/terms", label: "Terms" },
  { href: "/contact", label: "Contact us" },
  { href: "/delete-account", label: "Delete account" },
];

export function Footer() {
  return (
    <footer className="mt-16 border-t border-line py-8">
      <div className="mx-auto w-full max-w-6xl px-4 text-sm text-fg-muted">
        <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-3">
          <nav aria-label="Footer" className="flex flex-wrap gap-x-5 gap-y-2">
            {LINKS.map((l) => (
              <Link key={l.href} href={l.href} className="hover:text-fg hover:underline">
                {l.label}
              </Link>
            ))}
          </nav>
          <FollowUs />
        </div>
        <div className="mt-6 flex flex-wrap items-center justify-between gap-2">
          <span>&copy; 3PandaLabs LLC, USA.</span>
          <span>All rights reserved.</span>
          <p className="mt-1 basis-full text-xs">Built by pandas. Loved by people.</p>
        </div>
      </div>
    </footer>
  );
}
