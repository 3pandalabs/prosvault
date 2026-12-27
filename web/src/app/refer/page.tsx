"use client";

// E3: Refer & earn — the user's invite code + link, reward sizing, and the people
// they've invited. Rewards are bonus lead-credits paid into a pro wallet; while
// payments are off there are none, so this is a plain invite page.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Check, Copy, Gift } from "lucide-react";
import { api, errorMessage, type ReferralInfo } from "@/lib/api";
import { formatMinor } from "@/lib/format";
import { useAuth } from "@/lib/session";
import { Alert, Badge, Button, Card, Spinner } from "@/components/ui";

export default function ReferPage() {
  const { me, loading } = useAuth();
  const router = useRouter();
  const [data, setData] = useState<ReferralInfo | null>(null);
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState<"code" | "link" | null>(null);

  useEffect(() => {
    if (!loading && !me) router.replace("/login?next=/refer");
  }, [loading, me, router]);

  useEffect(() => {
    if (me) api.referral().then(setData).catch((e) => setErr(errorMessage(e)));
  }, [me]);

  async function copy(what: "code" | "link", text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      /* clipboard blocked — the field is selectable anyway */
    }
  }

  if (loading || !me) return <Spinner />;
  if (err && !data) return <main className="mx-auto max-w-2xl px-4 py-12"><Alert>{err}</Alert></main>;
  if (!data) return <Spinner />;

  const country = me.user.country;
  const rewards = !!data.paymentsEnabled;

  return (
    <main className="mx-auto max-w-2xl px-4 py-10">
      <div className="flex items-center gap-2">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent text-accent-fg">
          <Gift className="h-4 w-4" />
        </span>
        <h1 className="text-2xl font-semibold">{rewards ? "Refer & earn" : "Invite people"}</h1>
      </div>
      {rewards ? (
        <p className="mt-2 text-sm text-fg-muted">
          Invite a pro or a customer. When someone you invited becomes a pro, they get{" "}
          <strong>{data.rewardLeads.referred} free leads</strong> and you get{" "}
          <strong>{data.rewardLeads.referrer} free leads</strong> — credited to your pro wallet.
        </p>
      ) : (
        <p className="mt-2 text-sm text-fg-muted">
          Know a good pro, or someone who needs one? Share your link. ProsVault is free for customers and pros.
        </p>
      )}

      <Card className="mt-6">
        <label className="text-xs font-medium uppercase tracking-wide text-fg-muted">Your invite code</label>
        <div className="mt-1 flex items-center gap-2">
          <code className="flex-1 rounded-lg border border-line bg-bg-subtle px-3 py-2.5 font-mono text-lg tracking-widest">{data.code}</code>
          <Button size="sm" variant="outline" onClick={() => copy("code", data.code)}>
            {copied === "code" ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
          </Button>
        </div>
        <label className="mt-4 block text-xs font-medium uppercase tracking-wide text-fg-muted">Share link</label>
        <div className="mt-1 flex items-center gap-2">
          <input
            readOnly
            value={data.link}
            onFocus={(e) => e.currentTarget.select()}
            className="flex-1 rounded-lg border border-line bg-bg-subtle px-3 py-2.5 text-sm text-fg-muted"
          />
          <Button size="sm" variant="outline" onClick={() => copy("link", data.link)}>
            {copied === "link" ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
          </Button>
        </div>
      </Card>

      <div className={`mt-4 grid gap-3 ${rewards ? "grid-cols-3" : "grid-cols-2"}`}>
        <Card className="text-center">
          <div className="text-2xl font-semibold">{data.stats.invited}</div>
          <div className="text-xs text-fg-muted">Invited</div>
        </Card>
        <Card className="text-center">
          <div className="text-2xl font-semibold">{data.stats.qualified}</div>
          <div className="text-xs text-fg-muted">Became pros</div>
        </Card>
        {rewards && (
          <Card className="text-center">
            <div className="text-2xl font-semibold">{formatMinor(data.stats.earnedMinor, country)}</div>
            <div className="text-xs text-fg-muted">Credits earned</div>
          </Card>
        )}
      </div>

      <h2 className="mt-8 text-lg font-semibold">People you&apos;ve invited</h2>
      {data.referrals.length === 0 ? (
        <Card className="mt-3 text-center text-fg-muted">
          {rewards ? "No invites yet. Share your code to start earning free leads." : "No invites yet. Share your link to get started."}
        </Card>
      ) : (
        <div className="mt-3 space-y-2">
          {data.referrals.map((r) => (
            <Card key={r.id} className="flex items-center justify-between gap-2 py-3">
              <div>
                <div className="font-medium">{r.name}</div>
                <div className="text-xs text-fg-muted">Joined {new Date(r.createdAt).toLocaleDateString()}</div>
              </div>
              <div className="flex items-center gap-3">
                {rewards && r.earnedMinor > 0 && <span className="text-sm font-medium text-accent-strong">+{formatMinor(r.earnedMinor, country)}</span>}
                <Badge tone={r.status === "qualified" ? "green" : "accent"}>
                  {r.status === "qualified" ? "Became a pro" : "Signed up"}
                </Badge>
              </div>
            </Card>
          ))}
        </div>
      )}

      {rewards && (
        <p className="mt-6 text-center text-sm text-fg-muted">
          Credits are bonus leads for your pro wallet.{" "}
          <Link href="/pro/onboard" className="font-medium text-accent-strong hover:underline">
            Set up your pro profile
          </Link>{" "}
          to spend them.
        </p>
      )}
    </main>
  );
}
