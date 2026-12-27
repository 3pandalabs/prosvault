"use client";

import { LogOut, Menu, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { clsx } from "clsx";
import { useAuth } from "@/lib/session";
import { Logo } from "./Wordmark";

type NavLink = { href: string; label: string };

const FIND: NavLink = { href: "/pros", label: "Find pros" };
const POST: NavLink = { href: "/post", label: "Post a job" };
const SIGNED_OUT: NavLink[] = [FIND, { href: "/#how", label: "How it works" }];

const PILL = "rounded-full px-3 py-1.5 text-sm text-fg-muted hover:bg-bg-subtle hover:text-fg";

// Shared 3PandaLabs header (same shape as BorrowVault and TransitVault): logo with
// the attribution tag, pill links, sign out on the right, and one menu button on
// small screens. ProsVault has more links, so it switches to the menu below lg.
export function Header() {
  const { me, loading, signOut } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);

  const links: NavLink[] = me
    ? [
        FIND,
        POST,
        { href: "/dashboard", label: "Dashboard" },
        { href: "/saved", label: "Saved" },
        { href: "/refer", label: me.paymentsEnabled ? "Refer & earn" : "Invite" },
        { href: "/profile", label: "Profile" },
        ...(me.user.isPlatformAdmin ? [{ href: "/admin", label: "Admin" }] : []),
      ]
    : SIGNED_OUT;

  async function leave() {
    setOpen(false);
    await signOut();
    router.push("/");
  }

  const nav = links.map((l) => {
    const active = pathname === l.href || pathname.startsWith(`${l.href}/`);
    return (
      <Link
        key={l.href}
        href={l.href}
        onClick={() => setOpen(false)}
        aria-current={active ? "page" : undefined}
        className={clsx(PILL, active && "bg-bg-subtle font-medium text-fg")}
      >
        {l.label}
      </Link>
    );
  });

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-card/85 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2.5">
        <Logo />
        <nav aria-label="Main" className="hidden items-center gap-1 lg:flex">
          {loading ? null : nav}
        </nav>
        <div className="flex items-center gap-1 sm:gap-2">
          {loading ? null : me ? (
            <button onClick={leave} className={clsx(PILL, "hidden items-center gap-1 lg:inline-flex")}>
              <LogOut className="size-4" /> Sign out
            </button>
          ) : (
            <>
              <Link href="/login" className={clsx(PILL, "hidden sm:inline-flex")}>
                Log in
              </Link>
              <Link
                href="/post"
                className="whitespace-nowrap rounded-lg bg-accent px-3 py-1.5 text-sm font-medium text-accent-fg hover:bg-accent-strong"
              >
                Post a job
              </Link>
            </>
          )}
          <button
            className="rounded-full p-2 hover:bg-bg-subtle lg:hidden"
            aria-label="Menu"
            aria-expanded={open}
            onClick={() => setOpen((o) => !o)}
          >
            {open ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>
        </div>
      </div>
      {open && !loading ? (
        <div className="border-t border-line px-4 py-3 lg:hidden">
          <nav aria-label="Menu" className="flex flex-col gap-1">
            {nav}
            {me ? null : (
              <Link href="/login" onClick={() => setOpen(false)} className={clsx(PILL, "sm:hidden")}>
                Log in
              </Link>
            )}
          </nav>
          {me ? (
            <button onClick={leave} className="mt-2 inline-flex items-center gap-1 px-3 py-1.5 text-sm text-fg-muted hover:text-fg">
              <LogOut className="size-4" /> Sign out
            </button>
          ) : null}
        </div>
      ) : null}
    </header>
  );
}
