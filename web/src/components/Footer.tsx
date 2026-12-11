import Link from "next/link";
import { Hammer } from "lucide-react";

// Sitewide footer. Server component (no hooks), imported by app/layout.tsx.
// Only links to routes that actually exist in this app — no legal pages yet,
// so none are linked. Brand tokens: text-fg-muted / border-line / bg-card / text-accent.
const COLUMNS: { heading: string; links: { label: string; href: string }[] }[] = [
  {
    heading: "For customers",
    links: [
      { label: "Post a job", href: "/post" },
      { label: "Browse pros", href: "/pros" },
      { label: "How it works", href: "/#how" },
    ],
  },
  {
    heading: "For pros",
    links: [
      { label: "Offer your services", href: "/pro/onboard" },
      { label: "Log in", href: "/login" },
      { label: "Sign up", href: "/signup" },
    ],
  },
  {
    heading: "Company",
    links: [
      { label: "Contact", href: "/contact" },
      { label: "3PandaLabs", href: "https://3pandalabs.com" },
    ],
  },
];

export function Footer() {
  return (
    <footer className="mt-16 border-t border-line bg-card text-sm text-fg-muted">
      <div className="mx-auto grid max-w-6xl grid-cols-2 gap-8 px-4 py-12 sm:grid-cols-2 lg:grid-cols-4">
        {/* Brand + tagline */}
        <div className="col-span-2 lg:col-span-1">
          <Link href="/" className="flex items-center gap-2 font-semibold text-fg">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-accent text-accent-fg">
              <Hammer className="h-4 w-4" />
            </span>
            <span>ProsVault</span>
          </Link>
          <p className="mt-3 max-w-xs text-fg-muted">
            Hire trusted local pros. Post what you need done, get quotes from verified local pros in India and the US, then
            hire the one you like and pay them directly.
          </p>
        </div>

        {/* Link columns */}
        {COLUMNS.map((col) => {
          const external = (href: string) => href.startsWith("http");
          return (
            <nav key={col.heading} aria-label={col.heading} className="flex flex-col gap-2">
              <h2 className="font-semibold text-fg">{col.heading}</h2>
              {col.links.map((link) =>
                external(link.href) ? (
                  <a
                    key={link.label}
                    href={link.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:text-fg hover:underline"
                  >
                    {link.label}
                  </a>
                ) : (
                  <Link key={link.label} href={link.href} className="hover:text-fg hover:underline">
                    {link.label}
                  </Link>
                ),
              )}
            </nav>
          );
        })}
      </div>

      {/* Bottom bar */}
      <div className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-2 px-4 py-6 text-xs text-fg-muted sm:flex-row">
          <p>
            &copy; {new Date().getFullYear()} ProsVault · by{" "}
            <a href="https://3pandalabs.com" className="hover:text-fg hover:underline">
              3PandaLabs
            </a>
            . All rights reserved.
          </p>
          <p>Hire trusted local pros.</p>
        </div>
      </div>
    </footer>
  );
}
