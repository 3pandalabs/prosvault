import Link from "next/link";

export function Footer() {
  return (
    <footer className="mt-16 border-t border-line bg-card">
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 px-4 py-6 text-sm text-fg-muted sm:flex-row">
        <p>© {new Date().getFullYear()} ProsVault · by 3PandaLabs</p>
        <nav className="flex gap-5">
          <Link href="/pros" className="hover:text-fg">
            Find pros
          </Link>
          <Link href="/post" className="hover:text-fg">
            Post a job
          </Link>
          <Link href="/contact" className="hover:text-fg">
            Contact
          </Link>
          <Link href="/login" className="hover:text-fg">
            Log in
          </Link>
        </nav>
      </div>
    </footer>
  );
}
