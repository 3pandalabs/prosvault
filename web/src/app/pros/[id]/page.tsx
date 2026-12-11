"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { BadgeCheck, MapPin } from "lucide-react";
import { api, type Pro, type Review } from "@/lib/api";
import { Alert, Badge, Button, Card, Spinner, Stars } from "@/components/ui";
import { ProPhoto } from "@/components/ProPhoto";

export default function ProProfilePage() {
  const id = String(useParams().id);
  const [data, setData] = useState<{ pro: Pro; reviews: Review[] } | null>(null);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    api
      .getPro(id)
      .then(setData)
      .catch(() => setNotFound(true));
  }, [id]);

  if (notFound) return <main className="mx-auto max-w-2xl px-4 py-12"><Alert>This pro could not be found.</Alert></main>;
  if (!data) return <Spinner />;

  const { pro, reviews } = data;
  const firstCat = pro.categories[0]?.slug;

  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-semibold">{pro.businessName}</h1>
              {pro.verified && (
                <Badge tone="green">
                  <BadgeCheck className="h-3.5 w-3.5" /> Verified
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
          <Link href={`/post${firstCat ? `?category=${firstCat}` : ""}`}>
            <Button>Get a quote</Button>
          </Link>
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
      </Card>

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
              <Stars value={r.stars} />
              {r.comment && <p className="mt-2 text-sm">{r.comment}</p>}
              {r.proReply && (
                <div className="mt-3 rounded-lg bg-bg-subtle p-3 text-sm">
                  <span className="font-medium">{pro.businessName} replied:</span> {r.proReply}
                </div>
              )}
              <p className="mt-2 text-xs text-fg-muted">{new Date(r.createdAt).toLocaleDateString()}</p>
            </Card>
          ))}
        </div>
      )}
    </main>
  );
}
