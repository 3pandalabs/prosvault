"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ChevronDown, Gift, Hammer, Heart, LogOut, Shield, User as UserIcon } from "lucide-react";
import { useAuth } from "@/lib/session";
import { Button } from "./ui";

export function Header() {
  const { me, loading, signOut } = useAuth();
  const router = useRouter();
  const [open, setOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-card/90 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4">
        <Link href="/" className="flex items-center gap-2 font-semibold">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-accent text-accent-fg">
            <Hammer className="h-4 w-4" />
          </span>
          <span>ProsVault</span>
        </Link>

        <nav className="hidden items-center gap-6 text-sm text-fg-muted sm:flex">
          <Link href="/pros" className="hover:text-fg">
            Find pros
          </Link>
          <Link href="/#how" className="hover:text-fg">
            How it works
          </Link>
        </nav>

        <div className="flex items-center gap-2">
          {loading ? null : me ? (
            <>
              <Button size="sm" variant="ghost" onClick={() => router.push("/post")} className="hidden sm:inline-flex">
                Post a job
              </Button>
              <Button size="sm" variant="outline" onClick={() => router.push("/dashboard")}>
                Dashboard
              </Button>
              <div className="relative">
                <button
                  onClick={() => setOpen((v) => !v)}
                  className="flex items-center gap-1 rounded-lg px-2 py-1.5 text-sm hover:bg-bg-subtle"
                >
                  <span className="max-w-[9rem] truncate">{me.user.displayName}</span>
                  <ChevronDown className="h-4 w-4 text-fg-muted" />
                </button>
                {open && (
                  <div
                    className="absolute right-0 mt-1 w-56 rounded-lg border border-line bg-card py-1 shadow-lg"
                    onMouseLeave={() => setOpen(false)}
                  >
                    <div className="border-b border-line px-3 py-2">
                      <p className="truncate text-sm font-medium text-fg">{me.user.displayName}</p>
                      <p className="truncate text-xs text-fg-muted">{me.user.email}</p>
                    </div>
                    <Link
                      href="/profile"
                      className="flex items-center gap-2 px-3 py-2 text-sm hover:bg-bg-subtle"
                      onClick={() => setOpen(false)}
                    >
                      <UserIcon className="h-4 w-4" /> Profile
                    </Link>
                    <Link href="/saved" className="flex items-center gap-2 px-3 py-2 text-sm hover:bg-bg-subtle" onClick={() => setOpen(false)}>
                      <Heart className="h-4 w-4" /> Saved pros
                    </Link>
                    <Link href="/refer" className="flex items-center gap-2 px-3 py-2 text-sm hover:bg-bg-subtle" onClick={() => setOpen(false)}>
                      <Gift className="h-4 w-4" /> Refer &amp; earn
                    </Link>
                    <Link href="/dashboard" className="block px-3 py-2 text-sm hover:bg-bg-subtle" onClick={() => setOpen(false)}>
                      Dashboard
                    </Link>
                    {me.user.isPlatformAdmin && (
                      <Link
                        href="/admin"
                        className="flex items-center gap-2 px-3 py-2 text-sm text-accent hover:bg-bg-subtle"
                        onClick={() => setOpen(false)}
                      >
                        <Shield className="h-4 w-4" /> Admin
                      </Link>
                    )}
                    <button
                      onClick={async () => {
                        setOpen(false);
                        await signOut();
                        router.push("/");
                      }}
                      className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-fg-muted hover:bg-bg-subtle"
                    >
                      <LogOut className="h-4 w-4" /> Sign out
                    </button>
                  </div>
                )}
              </div>
            </>
          ) : (
            <>
              <Button size="sm" variant="ghost" onClick={() => router.push("/login")}>
                Log in
              </Button>
              <Button size="sm" onClick={() => router.push("/post")}>
                Post a job
              </Button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
