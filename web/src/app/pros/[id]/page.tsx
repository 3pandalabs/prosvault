// Public pro profile — server-rendered so crawlers get real HTML + metadata and
// a true 404 for a missing pro. Interactive bits (photos) are client islands.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Award, BadgeCheck, MapPin } from "lucide-react";
import { Badge, Button, Card, Stars } from "@/components/ui";
import { BookProPanel } from "@/components/BookProPanel";
import { ProPhoto } from "@/components/ProPhoto";
import { SafetyActions } from "@/components/SafetyActions";
import { SaveProButton } from "@/components/SaveProButton";
import { getProServer } from "@/lib/apiServer";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const data = await getProServer(id).catch(() => null);
  if (!data) return { title: "Pro not found — ProsVault" };
  const { pro } = data;
  const cats = pro.categories.map((c) => c.name).join(", ");
  // No "| ProsVault" here — the root layout's title template already appends "— ProsVault".
  const title = `${pro.businessName}${cats ? ` — ${cats}` : ""} in ${pro.city}`;
  const base =
    pro.bio?.trim() ||
    `${pro.businessName}${cats ? `: ${cats.toLowerCase()}` : ""} in ${pro.city}. ${pro.rating.count} review${pro.rating.count === 1 ? "" : "s"}, ${pro.jobsCompleted} jobs completed. Get a free quote on ProsVault.`;
  return {
    title,
    description: base.slice(0, 300),
    alternates: { canonical: `/pros/${id}` },
    openGraph: { title, description: base.slice(0, 300), url: `/pros/${id}`, type: "profile" },
    // Keep paused pros reachable by direct link but out of the index.
    robots: pro.status === "active" ? undefined : { index: false, follow: true },
  };
}

export default async function ProProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const data = await getProServer(id).catch(() => null);
  if (!data) notFound();
  const { pro, reviews } = data;
  const firstCat = pro.categories[0]?.slug;

  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-semibold">{pro.businessName}</h1>
              {pro.tier === "top" && (
                <Badge tone="amber">
                  <Award className="h-3.5 w-3.5" /> Top Pro
                </Badge>
              )}
              {pro.verified && (
                <Badge tone="green">
                  <BadgeCheck className="h-3.5 w-3.5" /> ID verified
                </Badge>
              )}
            </div>
            <div className="mt-1 flex items-center gap-3 text-sm text-fg-muted">
              <Stars value={pro.rating.avg} count={pro.rating.count} />
              <span>· {pro.jobsCompleted} jobs completed</span>
            </div>
            <p className="mt-1 flex items-center gap-1 text-sm text-fg-muted">
              <MapPin className="h-3.5 w-3.5" /> {pro.city}
            </p>
          </div>
          <div className="flex flex-col items-end gap-2">
            <Link href={`/post?pro=${pro.id}${firstCat ? `&category=${firstCat}` : ""}`}>
              <Button>Contact this pro</Button>
            </Link>
            <SaveProButton proId={pro.id} />
          </div>
        </div>

        <div className="mt-3 flex flex-wrap gap-1">
          {pro.categories.map((c) => (
            <Badge key={c.id} tone="accent">
              {c.name}
            </Badge>
          ))}
        </div>

        {pro.bio && <p className="mt-4 whitespace-pre-wrap text-sm text-fg">{pro.bio}</p>}
        {pro.serviceAreas.length > 0 && (
          <p className="mt-3 text-sm text-fg-muted">Serves: {pro.serviceAreas.join(", ")}</p>
        )}
        <div className="mt-4">
          <SafetyActions report={{ targetType: "pro", targetId: pro.id }} block={{ proId: pro.id }} ownProId={pro.id} />
        </div>
      </Card>

      {pro.verified && (
        <p className="mt-2 text-xs text-fg-muted">ID verified means we checked this pro&apos;s ID. It is not a background check.</p>
      )}

      <BookProPanel proId={pro.id} country={pro.country} categories={pro.categories} />

      {pro.photoKeys.length > 0 && (
        <>
          <h2 className="mb-3 mt-8 text-lg font-semibold">Work gallery</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {pro.photoKeys.map((key) => (
              <div key={key} className="aspect-square overflow-hidden rounded-lg bg-bg-subtle">
                <ProPhoto
                  photoKey={key}
                  alt={`${pro.businessName} work sample`}
                  className="h-full w-full max-w-full object-cover"
                />
              </div>
            ))}
          </div>
        </>
      )}

      <h2 className="mb-3 mt-8 text-lg font-semibold">Reviews</h2>
      {reviews.length === 0 ? (
        <p className="text-sm text-fg-muted">No reviews yet.</p>
      ) : (
        <div className="space-y-3">
          {reviews.map((r) => (
            <Card key={r.id}>
              <div className="flex flex-wrap items-center gap-2">
                <Stars value={r.stars} />
                <Badge tone="green"><BadgeCheck className="h-3 w-3" /> Verified hire</Badge>
              </div>
              {r.comment && <p className="mt-2 text-sm">{r.comment}</p>}
              {r.proReply && (
                <div className="mt-3 rounded-lg bg-bg-subtle p-3 text-sm">
                  <span className="font-medium">{pro.businessName} replied:</span> {r.proReply}
                </div>
              )}
              <div className="mt-2 flex items-center justify-between gap-3">
                <p className="text-xs text-fg-muted">{new Date(r.createdAt).toLocaleDateString()}</p>
                <SafetyActions report={{ targetType: "review", targetId: r.id }} />
              </div>
            </Card>
          ))}
        </div>
      )}
    </main>
  );
}
