"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, type Category, errorMessage, type UsRail } from "@/lib/api";
import { useAuth } from "@/lib/session";
import { ImageUploader } from "@/components/ImageUploader";
import { Alert, Button, Card, Field, Input, Select, Spinner, Textarea } from "@/components/ui";

const RAILS: UsRail[] = ["venmo", "zelle", "cashapp", "paypal"];

export default function OnboardPage() {
  const { me, loading, refresh } = useAuth();
  const router = useRouter();
  const [checking, setChecking] = useState(true);
  const [cats, setCats] = useState<Category[]>([]);

  const [businessName, setBusinessName] = useState("");
  const [bio, setBio] = useState("");
  const [city, setCity] = useState("");
  const [serviceAreas, setServiceAreas] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [photoKeys, setPhotoKeys] = useState<string[]>([]);
  const [idProofKeys, setIdProofKeys] = useState<string[]>([]);
  const [payUpiVpa, setPayUpiVpa] = useState("");
  const [payRail, setPayRail] = useState<UsRail>("venmo");
  const [payHandle, setPayHandle] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!loading && !me) router.replace("/login?next=/pro/onboard");
  }, [loading, me, router]);

  // If they already have a pro profile, skip onboarding.
  useEffect(() => {
    if (!me) return;
    api
      .myPro()
      .then(() => router.replace("/dashboard/leads"))
      .catch(() => setChecking(false));
  }, [me, router]);

  useEffect(() => {
    api.categories().then((r) => setCats(r.categories)).catch(() => setCats([]));
  }, []);

  function toggle(id: string) {
    setPicked((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }

  if (loading || !me || checking) return <Spinner />;

  if (!me.user.emailVerified) {
    return (
      <main className="mx-auto max-w-lg px-4 py-12">
        <Alert tone="info">
          Confirm your email before creating a pro profile.{" "}
          <button className="font-medium underline" onClick={() => api.resendVerify().catch(() => {})}>
            Resend link
          </button>
        </Alert>
      </main>
    );
  }

  const country = me.user.country;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    if (picked.size === 0) return setErr("Pick at least one category you offer.");
    setBusy(true);
    try {
      const payout =
        country === "IN"
          ? payUpiVpa
            ? { payUpiVpa }
            : {}
          : payHandle
            ? { payRail, payHandle }
            : {};
      await api.createPro({
        businessName,
        bio: bio || undefined,
        city,
        serviceAreas: serviceAreas
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        categoryIds: [...picked],
        photoKeys,
        ...payout,
      });
      // Optional: if they attached an ID, submit it for verification now.
      if (idProofKeys[0]) await api.submitKyc(idProofKeys[0]).catch(() => {});
      await refresh();
      router.push("/dashboard/leads");
    } catch (e) {
      setErr(errorMessage(e));
      setBusy(false);
    }
  }

  const home = cats.filter((c) => c.groupKey === "home");
  const pro = cats.filter((c) => c.groupKey === "professional");

  return (
    <main className="mx-auto max-w-lg px-4 py-12">
      <h1 className="mb-2 text-2xl font-semibold">Become a pro</h1>
      <p className="mb-6 text-sm text-fg-muted">Set up your profile so we can match you with local jobs. Leads are free right now.</p>
      <Card>
        <form onSubmit={submit}>
          {err && <div className="mb-4"><Alert>{err}</Alert></div>}
          <Field label="Business / your name" htmlFor="bn">
            <Input id="bn" value={businessName} onChange={(e) => setBusinessName(e.target.value)} minLength={2} maxLength={120} required />
          </Field>
          <Field label="About you" htmlFor="bio" hint="Experience, what you specialise in.">
            <Textarea id="bio" rows={3} value={bio} onChange={(e) => setBio(e.target.value)} maxLength={2000} />
          </Field>
          <Field label="City" htmlFor="city">
            <Input id="city" value={city} onChange={(e) => setCity(e.target.value)} required />
          </Field>
          <Field label={country === "US" ? "ZIP codes served (comma-separated)" : "Areas / PIN codes served (comma-separated)"} htmlFor="areas" hint="Optional. Jobs in these, or your city, match you.">
            <Input id="areas" value={serviceAreas} onChange={(e) => setServiceAreas(e.target.value)} />
          </Field>

          <div className="mb-4">
            <p className="mb-1.5 text-sm font-medium">Services you offer</p>
            <div className="max-h-56 overflow-y-auto rounded-lg border border-line p-2">
              {[["Home services", home], ["Professional", pro]].map(([label, list]) => (
                <div key={label as string} className="mb-2">
                  <p className="px-1 py-1 text-xs font-semibold uppercase text-fg-muted">{label as string}</p>
                  <div className="grid grid-cols-2 gap-1">
                    {(list as Category[]).map((c) => (
                      <label key={c.id} className="flex items-center gap-2 rounded px-1 py-1 text-sm hover:bg-bg-subtle">
                        <input type="checkbox" checked={picked.has(c.id)} onChange={() => toggle(c.id)} />
                        {c.name}
                      </label>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <ImageUploader
            purpose="portfolio"
            value={photoKeys}
            onChange={setPhotoKeys}
            max={8}
            label="Portfolio photos"
            hint="Optional. Show off past work — these appear on your public profile."
          />

          <ImageUploader
            purpose="kyc"
            value={idProofKeys}
            onChange={setIdProofKeys}
            max={1}
            label="ID verification (optional)"
            hint="Upload a government ID (image or PDF) to get a Verified badge. Only our team can see it."
          />

          <p className="mb-1.5 text-sm font-medium">How customers pay you</p>
          <p className="mb-2 text-xs text-fg-muted">
            Customers pay you directly — ProsVault never holds this money. You can add this later too.
          </p>
          {country === "IN" ? (
            <Field label="UPI ID (VPA)" htmlFor="upi">
              <Input id="upi" value={payUpiVpa} onChange={(e) => setPayUpiVpa(e.target.value)} placeholder="name@bank" />
            </Field>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <Field label="Payment app" htmlFor="rail">
                <Select id="rail" value={payRail} onChange={(e) => setPayRail(e.target.value as UsRail)}>
                  {RAILS.map((r) => (
                    <option key={r} value={r}>
                      {r[0].toUpperCase() + r.slice(1)}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Handle" htmlFor="handle">
                <Input id="handle" value={payHandle} onChange={(e) => setPayHandle(e.target.value)} placeholder="@you" />
              </Field>
            </div>
          )}

          <Button type="submit" loading={busy} className="mt-2 w-full">
            Create pro profile
          </Button>
        </form>
      </Card>
    </main>
  );
}
