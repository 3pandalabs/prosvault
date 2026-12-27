"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { Sparkles } from "lucide-react";
import { api, type Category, type IntakeResult, type Pro, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/session";
import { ImageUploader } from "@/components/ImageUploader";
import { Turnstile, turnstileEnabled } from "@/components/Turnstile";
import { Alert, Badge, Button, Card, Field, Input, Select, Spinner, Textarea } from "@/components/ui";

function PostForm() {
  const router = useRouter();
  const params = useSearchParams();
  const { me, loading, refresh } = useAuth();

  const [cats, setCats] = useState<Category[] | null>(null);
  const [categoryId, setCategoryId] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [city, setCity] = useState("");
  const [area, setArea] = useState("");
  const [timing, setTiming] = useState<"urgent" | "within_week" | "flexible">("flexible");
  const [budgetMin, setBudgetMin] = useState("");
  const [budgetMax, setBudgetMax] = useState("");
  const [contactName, setContactName] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [photoKeys, setPhotoKeys] = useState<string[]>([]);
  const [token, setToken] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [resent, setResent] = useState(false);
  const [done, setDone] = useState<{ requestId: string; matched: number } | null>(null);
  // B1 direct contact: when ?pro=<id> is present, this request goes to that one pro.
  const [targetPro, setTargetPro] = useState<Pro | null>(null);
  const proId = params.get("pro");
  // B4 geo matching: optional precise location so nearby pros match by distance.
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [geoErr, setGeoErr] = useState("");

  function detectLocation() {
    setGeoErr("");
    if (!navigator.geolocation) return setGeoErr("Location isn't available in this browser.");
    navigator.geolocation.getCurrentPosition(
      (p) => setCoords({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => setGeoErr("Couldn't get your location — your city is enough."),
    );
  }
  // E2 AI intake: describe-your-problem → suggested category + drafted title.
  const [intakeText, setIntakeText] = useState("");
  const [intakeBusy, setIntakeBusy] = useState(false);
  const [suggestions, setSuggestions] = useState<IntakeResult["suggestions"] | null>(null);

  // Auth gate
  useEffect(() => {
    if (!loading && !me) router.replace("/login?next=/post");
  }, [loading, me, router]);

  // Prefill from the user + query
  useEffect(() => {
    if (me) {
      setContactName((v) => v || me.user.displayName);
      setContactPhone((v) => v || me.user.phone);
    }
  }, [me]);

  useEffect(() => {
    api
      .categories()
      .then((r) => {
        setCats(r.categories);
        const slug = params.get("category");
        const q = params.get("q");
        if (slug) {
          const hit = r.categories.find((c) => c.slug === slug);
          if (hit) setCategoryId(hit.id);
        }
        if (q) setTitle((v) => v || q);
      })
      .catch(() => setCats([]));
  }, [params]);

  // Load the targeted pro (direct contact) and default the category to one they serve.
  useEffect(() => {
    if (!proId) return;
    api
      .getPro(proId)
      .then((d) => {
        setTargetPro(d.pro);
        setCategoryId((v) => v || d.pro.categories[0]?.id || "");
      })
      .catch(() => {});
  }, [proId]);

  const grouped = useMemo(() => {
    const home = (cats ?? []).filter((c) => c.groupKey === "home");
    const pro = (cats ?? []).filter((c) => c.groupKey === "professional");
    return { home, pro };
  }, [cats]);

  const country = me?.user.country ?? "IN";
  const verified = me?.user.emailVerified ?? false;

  async function describe() {
    if (intakeText.trim().length < 3) return;
    setIntakeBusy(true);
    try {
      const r = await api.classifyIntake(intakeText, country);
      setSuggestions(r.suggestions);
      if (r.suggestions[0]) setCategoryId(r.suggestions[0].categoryId);
      setTitle((v) => v || r.title);
      setDescription((v) => v || r.description);
    } catch {
      /* non-fatal — the form still works manually */
    } finally {
      setIntakeBusy(false);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    if (!categoryId) return setErr("Pick a category.");
    const min = budgetMin ? Math.round(Number(budgetMin) * 100) : undefined;
    const max = budgetMax ? Math.round(Number(budgetMax) * 100) : undefined;
    if (min !== undefined && max !== undefined && max < min) return setErr("Max budget can't be below min.");
    setBusy(true);
    try {
      const r = await api.postRequest({
        categoryId,
        title,
        description: description || undefined,
        city,
        area: area || undefined,
        lat: coords?.lat,
        lng: coords?.lng,
        timing,
        budgetMinMinor: min,
        budgetMaxMinor: max,
        photoKeys,
        contactName,
        contactPhone,
        turnstileToken: token || undefined,
        targetProId: proId || undefined,
      });
      setDone({ requestId: r.request.id, matched: r.matchedPros });
    } catch (e) {
      setErr(errorMessage(e));
      setBusy(false);
    }
  }

  if (loading || !me || cats === null) return <Spinner />;

  if (done) {
    return (
      <main className="mx-auto max-w-lg px-4 py-12">
        <Card>
          <Alert tone="success">
            {targetPro
              ? `Your request was sent to ${targetPro.businessName}. You'll get a quote if they respond.`
              : `Your job is posted — ${done.matched} ${done.matched === 1 ? "pro" : "pros"} matched. You'll get quotes as they respond.`}
          </Alert>
          <div className="mt-4 flex gap-2">
            <Link href={`/dashboard/requests/${done.requestId}`}>
              <Button>View job & quotes</Button>
            </Link>
            <Link href="/dashboard">
              <Button variant="outline">Dashboard</Button>
            </Link>
          </div>
        </Card>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-lg px-4 py-12">
      <h1 className="mb-2 text-2xl font-semibold">{targetPro ? `Contact ${targetPro.businessName}` : "Post a job"}</h1>
      <p className="mb-6 text-sm text-fg-muted">
        {targetPro ? "Send your job to this pro — only they'll see it." : "It's free. Local pros will send you quotes."}
      </p>

      {targetPro && (
        <div className="mb-4">
          <Alert tone="info">
            You&apos;re contacting <strong>{targetPro.businessName}</strong>{" "}
            directly — only they&apos;ll see this request.
          </Alert>
        </div>
      )}

      {!verified && (
        <div className="mb-4">
          <Alert tone="info">
            Confirm your email before posting — check your inbox for the link.{" "}
            <button
              className="font-medium underline"
              onClick={async () => {
                await api.resendVerify().catch(() => {});
                setResent(true);
                await refresh();
              }}
            >
              Resend
            </button>
            {resent && <span className="ml-1">Sent.</span>}
          </Alert>
        </div>
      )}

      {!targetPro && (
        <Card className="mb-4 border-accent/40 bg-accent/5">
          <label htmlFor="intake" className="flex items-center gap-2 text-sm font-medium">
            <Sparkles className="h-4 w-4 text-accent-strong" /> Describe your problem and we&apos;ll fill this in
          </label>
          <Textarea
            id="intake"
            rows={2}
            value={intakeText}
            onChange={(e) => setIntakeText(e.target.value)}
            maxLength={2000}
            placeholder="e.g. My kitchen tap is leaking and the drain is clogged"
            className="mt-2"
          />
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Button type="button" size="sm" loading={intakeBusy} disabled={intakeText.trim().length < 3} onClick={describe}>
              Suggest category &amp; title
            </Button>
            {suggestions?.length === 0 && <span className="text-sm text-fg-muted">No match — pick a category below.</span>}
            {suggestions?.map((s) => (
              <button
                key={s.categoryId}
                type="button"
                onClick={() => setCategoryId(s.categoryId)}
                className={`rounded-full border px-3 py-1 text-sm ${categoryId === s.categoryId ? "border-accent bg-accent text-accent-fg" : "border-line hover:border-accent"}`}
              >
                {s.name}
              </button>
            ))}
          </div>
          {suggestions && suggestions.length > 0 && (
            <p className="mt-2 flex items-center gap-1 text-xs text-fg-muted">
              <Badge tone="accent">Suggested</Badge> We filled the category, title and details below — edit anything before posting.
            </p>
          )}
        </Card>
      )}

      <Card>
        <form onSubmit={submit}>
          {err && (
            <div className="mb-4">
              <Alert>{err}</Alert>
            </div>
          )}
          <Field label="Category" htmlFor="cat">
            <Select id="cat" value={categoryId} onChange={(e) => setCategoryId(e.target.value)} required>
              <option value="">Choose a service…</option>
              {targetPro ? (
                targetPro.categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))
              ) : (
                <>
                  <optgroup label="Home services">
                    {grouped.home.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Professional">
                    {grouped.pro.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </optgroup>
                </>
              )}
            </Select>
          </Field>
          <Field label="Title" htmlFor="title" hint="A short summary, e.g. “Fix leaking kitchen tap”.">
            <Input id="title" value={title} onChange={(e) => setTitle(e.target.value)} minLength={4} maxLength={140} required />
          </Field>
          <Field label="Details" htmlFor="desc">
            <Textarea id="desc" rows={4} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={4000} placeholder="What needs doing? Any specifics a pro should know?" />
          </Field>
          <ImageUploader
            purpose="job"
            value={photoKeys}
            onChange={setPhotoKeys}
            max={6}
            label="Photos (optional)"
            hint="Add photos of the job so pros can quote more accurately."
          />
          <div className="grid grid-cols-2 gap-3">
            <Field label="City" htmlFor="city">
              <Input id="city" value={city} onChange={(e) => setCity(e.target.value)} required />
            </Field>
            <Field label={country === "US" ? "ZIP (optional)" : "PIN / area (optional)"} htmlFor="area">
              <Input id="area" value={area} onChange={(e) => setArea(e.target.value)} maxLength={40} />
            </Field>
          </div>
          <div className="mb-3 flex items-center gap-2 text-sm text-fg-muted">
            <Button type="button" size="sm" variant="ghost" onClick={detectLocation}>
              {coords ? "Location added ✓" : "Use my location (optional)"}
            </Button>
            <span className="text-xs">Helps nearby pros find your job.</span>
            {geoErr && <span className="text-xs">{geoErr}</span>}
          </div>
          <Field label="When?" htmlFor="timing">
            <Select id="timing" value={timing} onChange={(e) => setTiming(e.target.value as typeof timing)}>
              <option value="urgent">Urgent (ASAP)</option>
              <option value="within_week">Within a week</option>
              <option value="flexible">I&apos;m flexible</option>
            </Select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={`Budget min (${country === "US" ? "$" : "₹"})`} htmlFor="bmin">
              <Input id="bmin" inputMode="decimal" value={budgetMin} onChange={(e) => setBudgetMin(e.target.value)} placeholder="optional" />
            </Field>
            <Field label={`Budget max (${country === "US" ? "$" : "₹"})`} htmlFor="bmax">
              <Input id="bmax" inputMode="decimal" value={budgetMax} onChange={(e) => setBudgetMax(e.target.value)} placeholder="optional" />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Contact name" htmlFor="cname">
              <Input id="cname" value={contactName} onChange={(e) => setContactName(e.target.value)} required />
            </Field>
            <Field label="Contact phone" htmlFor="cphone" hint="Shown only to a pro who responds.">
              <Input id="cphone" value={contactPhone} onChange={(e) => setContactPhone(e.target.value)} required />
            </Field>
          </div>
          {turnstileEnabled && <Turnstile action="post_job" onToken={setToken} />}
          <Button type="submit" loading={busy} disabled={!verified} className="mt-2 w-full">
            {targetPro ? `Send request to ${targetPro.businessName}` : "Post job & get quotes"}
          </Button>
        </form>
      </Card>
    </main>
  );
}

export default function PostPage() {
  return (
    <Suspense fallback={<Spinner />}>
      <PostForm />
    </Suspense>
  );
}
