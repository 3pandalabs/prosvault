"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { Award, BadgeCheck, MapPin } from "lucide-react";
import { api, type Category, type Country, type Pro } from "@/lib/api";
import { useAuth } from "@/lib/session";
import { Badge, Button, Card, Input, Select, Spinner, Stars } from "@/components/ui";
import { ProPhoto } from "@/components/ProPhoto";
import { SaveProButton } from "@/components/SaveProButton";

function CardThumb({ pro }: { pro: Pro }) {
  const key = pro.photoKeys[0];
  return (
    <div className="relative mb-3 aspect-video w-full overflow-hidden rounded-lg bg-bg-subtle">
      <div className="absolute inset-0 flex items-center justify-center text-3xl font-semibold text-fg-muted/50">
        {pro.businessName.charAt(0).toUpperCase()}
      </div>
      {key && (
        <ProPhoto
          photoKey={key}
          alt={`${pro.businessName} work sample`}
          className="absolute inset-0 h-full w-full object-cover"
        />
      )}
    </div>
  );
}

function Browse() {
  const router = useRouter();
  const params = useSearchParams();
  const { me } = useAuth();
  const [cats, setCats] = useState<Category[]>([]);
  const [pros, setPros] = useState<Pro[] | null>(null);
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!me) return setSavedIds(new Set());
    api.savedPros().then((r) => setSavedIds(new Set(r.pros.map((p) => p.id)))).catch(() => {});
  }, [me]);

  const country = (params.get("country") as Country) || "IN";
  const category = params.get("category") || "";
  const city = params.get("city") || "";
  const verifiedOnly = params.get("verifiedOnly") === "1";

  const [cityInput, setCityInput] = useState(city);

  useEffect(() => {
    api.categories().then((r) => setCats(r.categories)).catch(() => setCats([]));
  }, []);

  const load = useCallback(() => {
    setPros(null);
    api
      .browsePros({ country, category, city, verifiedOnly: verifiedOnly || undefined })
      .then((r) => setPros(r.pros))
      .catch(() => setPros([]));
  }, [country, category, city, verifiedOnly]);

  useEffect(load, [load]);

  function setParam(patch: Record<string, string>) {
    const p = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v) p.set(k, v);
      else p.delete(k);
    }
    router.push(`/pros?${p.toString()}`);
  }

  return (
    <main className="mx-auto max-w-6xl px-4 py-10">
      <h1 className="text-2xl font-semibold">Find local pros</h1>

      <div className="mt-5 grid gap-3 sm:grid-cols-4">
        <Select value={country} onChange={(e) => setParam({ country: e.target.value })}>
          <option value="IN">India</option>
          <option value="US">USA</option>
        </Select>
        <Select value={category} onChange={(e) => setParam({ category: e.target.value })}>
          <option value="">All categories</option>
          {cats.map((c) => (
            <option key={c.id} value={c.slug}>
              {c.name}
            </option>
          ))}
        </Select>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setParam({ city: cityInput });
          }}
        >
          <Input placeholder="City" value={cityInput} onChange={(e) => setCityInput(e.target.value)} />
        </form>
        <label className="flex items-center gap-2 text-sm text-fg-muted">
          <input type="checkbox" checked={verifiedOnly} onChange={(e) => setParam({ verifiedOnly: e.target.checked ? "1" : "" })} />
          ID verified only
        </label>
      </div>

      {pros === null ? (
        <Spinner />
      ) : pros.length === 0 ? (
        <Card className="mt-8 text-center text-fg-muted">
          No pros here yet.{" "}
          <Link href="/post" className="font-medium text-accent-strong hover:underline">
            Post a job
          </Link>{" "}
          and we&apos;ll match you as pros join.
        </Card>
      ) : (
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {pros.map((p) => (
            <Link key={p.id} href={`/pros/${p.id}`}>
              <Card className="h-full transition-colors hover:border-accent">
                <CardThumb pro={p} />
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-semibold">{p.businessName}</h3>
                  <div className="flex shrink-0 flex-wrap items-center justify-end gap-1">
                    {p.tier === "top" && (
                      <Badge tone="amber">
                        <Award className="h-3.5 w-3.5" /> Top Pro
                      </Badge>
                    )}
                    {p.verified && (
                      <Badge tone="green">
                        <BadgeCheck className="h-3.5 w-3.5" /> ID verified
                      </Badge>
                    )}
                    <SaveProButton proId={p.id} saved={savedIds.has(p.id)} compact />
                  </div>
                </div>
                <div className="mt-1 flex items-center gap-3 text-sm text-fg-muted">
                  <Stars value={p.rating.avg} count={p.rating.count} />
                  <span>· {p.jobsCompleted} jobs</span>
                </div>
                <p className="mt-1 flex items-center gap-1 text-sm text-fg-muted">
                  <MapPin className="h-3.5 w-3.5" /> {p.city}
                </p>
                {p.bio && <p className="mt-2 line-clamp-2 text-sm text-fg-muted">{p.bio}</p>}
                <div className="mt-3 flex flex-wrap gap-1">
                  {p.categories.slice(0, 3).map((c) => (
                    <Badge key={c.id}>{c.name}</Badge>
                  ))}
                </div>
              </Card>
            </Link>
          ))}
        </div>
      )}

      <div className="mt-10 text-center">
        <p className="mb-2 text-sm text-fg-muted">Can&apos;t find the right pro?</p>
        <Button onClick={() => router.push("/post")}>Post a job instead</Button>
      </div>
    </main>
  );
}

export default function ProsPage() {
  return (
    <Suspense fallback={<Spinner />}>
      <Browse />
    </Suspense>
  );
}
