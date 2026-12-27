"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { errorMessage } from "@/lib/api";
import { type Block, listBlocks, unblockUser } from "@/lib/safetyApi";
import { useAuth } from "@/lib/session";
import { Alert, Button, Card, Spinner } from "@/components/ui";

export default function BlockedPage() {
  const { me, loading } = useAuth();
  const router = useRouter();
  const [blocks, setBlocks] = useState<Block[] | null>(null);
  const [busyId, setBusyId] = useState("");
  const [err, setErr] = useState("");

  useEffect(() => {
    if (!loading && !me) router.replace("/login?next=/blocked");
  }, [loading, me, router]);

  useEffect(() => {
    if (me) listBlocks().then((r) => setBlocks(r.blocks)).catch((e) => { setBlocks([]); setErr(errorMessage(e)); });
  }, [me]);

  async function unblock(id: string) {
    setBusyId(id);
    setErr("");
    try {
      await unblockUser(id);
      setBlocks((b) => (b ?? []).filter((x) => x.id !== id));
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setBusyId("");
    }
  }

  if (loading || !me || !blocks) return <Spinner />;

  return (
    <main className="mx-auto max-w-2xl px-4 py-10">
      <h1 className="text-2xl font-semibold">Blocked people</h1>
      {err && <div className="mt-4"><Alert>{err}</Alert></div>}
      {blocks.length === 0 ? (
        <Card className="mt-6 text-center text-fg-muted">You haven&apos;t blocked anyone.</Card>
      ) : (
        <div className="mt-6 space-y-3">
          {blocks.map((b) => (
            <Card key={b.id} className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate font-medium">{b.label}</p>
                <p className="text-xs text-fg-muted">Blocked {new Date(b.createdAt).toLocaleDateString()}</p>
              </div>
              <Button size="sm" variant="outline" loading={busyId === b.id} onClick={() => unblock(b.id)}>
                Unblock
              </Button>
            </Card>
          ))}
        </div>
      )}
    </main>
  );
}
