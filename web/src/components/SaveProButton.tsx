"use client";

// Save/shortlist toggle for a pro (A3). A client island so it works both inside
// the server-rendered profile page and the client directory cards. Pass `saved`
// when the caller already knows the state (directory, which fetches once); omit it
// and the button resolves its own state for a signed-in user.
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Heart } from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/session";

export function SaveProButton({ proId, saved: initial, compact }: { proId: string; saved?: boolean; compact?: boolean }) {
  const { me } = useAuth();
  const router = useRouter();
  const [saved, setSaved] = useState<boolean | undefined>(initial);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (initial !== undefined || !me) return;
    api
      .savedPros()
      .then((r) => setSaved(r.pros.some((p) => p.id === proId)))
      .catch(() => {});
  }, [initial, me, proId]);

  async function toggle(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (!me) {
      router.push(`/login?next=/pros/${proId}`);
      return;
    }
    const prev = saved;
    setSaved(!prev); // optimistic
    setBusy(true);
    try {
      const r = await api.savePro(proId);
      setSaved(r.saved);
    } catch {
      setSaved(prev);
    } finally {
      setBusy(false);
    }
  }

  const filled = saved === true;
  return (
    <button
      type="button"
      onClick={toggle}
      disabled={busy}
      aria-pressed={filled}
      aria-label={filled ? "Saved — tap to remove" : "Save this pro"}
      title={filled ? "Saved" : "Save"}
      className={`inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1.5 text-sm transition-colors hover:bg-bg-subtle ${filled ? "text-red-500" : "text-fg-muted"}`}
    >
      <Heart className="h-4 w-4" fill={filled ? "currentColor" : "none"} />
      {!compact && <span>{filled ? "Saved" : "Save"}</span>}
    </button>
  );
}
