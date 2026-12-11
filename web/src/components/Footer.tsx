import { FollowUs } from "@/components/FollowUs";
import Link from "next/link";

// Sitewide footer. Server component (no hooks), imported by app/layout.tsx.
// Compact single-row layout matching the other 3PandaLabs apps.
// Brand tokens: text-fg-muted / border-line / hover:text-fg.
export function Footer() {
  return (
    <footer className="mt-16 border-t border-line px-6 py-8">
      <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-2 text-sm text-fg-muted">
        <FollowUs />
        <span>&copy; 3PandaLabs LLC, USA.</span>
        <nav aria-label="Legal" className="flex gap-4">
          <Link href="/privacy" className="hover:text-fg hover:underline">
            Privacy
          </Link>
          <Link href="/terms" className="hover:text-fg hover:underline">
            Terms
          </Link>
          <Link href="/contact" className="hover:text-fg hover:underline">
            Contact us
          </Link>
          <Link href="/delete-account" className="hover:text-fg hover:underline">
            Delete account
          </Link>
        </nav>
        <span>All rights reserved.</span>
        <p className="mt-1 basis-full text-xs text-fg-muted">Built by pandas. Loved by people.</p>
      </div>
    </footer>
  );
}
