"use client";

// A3: the customer's shortlisted pros, with a one-tap re-contact (B1 direct lead).
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { MapPin } from "lucide-react";
import { api, type Pro } from "@/lib/api";
import { useAuth } from "@/lib/session";
import { Badge, Button, Card, Spinner, Stars } from "@/components/ui";
import { SaveProButton } from "@/components/SaveProButton";

export default function SavedPage() {
  const { me, loading } = useAuth();
  const router = useRouter();
  const [pros, setPros] = useState<Pro[] | null>(null);

  useEffect(() => {
    if (!loading && !me) router.replace("/login?next=/saved");
  }, [loading, me, router]);

  useEffect(() => {
    if (me) api.savedPros().then((r) => setPros(r.pros)).catch(() => setPros([]));
  }, [me]);

  if (loading || !me || pros === null) return <Spinner />;

  return (
    <main className="mx-auto max-w-5xl px-4 py-10">
      <h1 className="text-2xl font-semibold">Saved pros</h1>
      {pros.length === 0 ? (
        <Card className="mt-6 text-center text-fg-muted">
          No saved pros yet. Tap the heart on a pro to shortlist them, then re-contact anytime.{" "}
          <Link href="/pros" className="font-medium text-accent-strong hover:underline">
            Browse pros
          </Link>
        </Card>
      ) : (
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {pros.map((p) => {
            const firstCat = p.categories[0]?.slug;
            return (
              <Card key={p.id} className="flex h-full flex-col">
                <div className="flex items-start justify-between gap-2">
                  <Link href={`/pros/${p.id}`} className="font-semibold hover:underline">
                    {p.businessName}
                  </Link>
                  <SaveProButton proId={p.id} saved compact />
                </div>
                <div className="mt-1 flex items-center gap-3 text-sm text-fg-muted">
                  <Stars value={p.rating.avg} count={p.rating.count} />
                  <span>· {p.jobsCompleted} jobs</span>
                </div>
                <p className="mt-1 flex items-center gap-1 text-sm text-fg-muted">
                  <MapPin className="h-3.5 w-3.5" /> {p.city}
                </p>
                <div className="mt-3 flex flex-wrap gap-1">
                  {p.categories.slice(0, 3).map((c) => (
                    <Badge key={c.id}>{c.name}</Badge>
                  ))}
                </div>
                <div className="mt-auto pt-3">
                  <Link href={`/post?pro=${p.id}${firstCat ? `&category=${firstCat}` : ""}`}>
                    <Button size="sm">Contact</Button>
                  </Link>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </main>
  );
}
