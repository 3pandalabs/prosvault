"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { MessageCircle } from "lucide-react";
import { api, type ConversationSummary, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/session";
import { Alert, Badge, Card, Spinner } from "@/components/ui";
import { Chat } from "@/components/Chat";

export default function MessagesPage() {
  const { me, loading } = useAuth();
  const router = useRouter();
  const [convos, setConvos] = useState<ConversationSummary[] | null>(null);
  const [err, setErr] = useState("");
  const [open, setOpen] = useState<ConversationSummary | null>(null);

  useEffect(() => {
    if (!loading && !me) router.replace("/login?next=/dashboard/messages");
  }, [loading, me, router]);

  const load = useCallback(() => {
    api.conversations().then((r) => setConvos(r.conversations)).catch((e) => setErr(errorMessage(e)));
  }, []);

  useEffect(() => {
    if (me) load();
  }, [me, load]);

  if (loading || !me) return <Spinner />;
  if (err && !convos) return <main className="mx-auto max-w-2xl px-4 py-12"><Alert>{err}</Alert></main>;
  if (!convos) return <Spinner />;

  return (
    <main className="mx-auto max-w-2xl px-4 py-10">
      <h1 className="text-2xl font-semibold">Messages</h1>
      {convos.length === 0 ? (
        <Card className="mt-6 text-center text-fg-muted">
          No conversations yet. Message a pro on one of your jobs, or a customer on a lead you&apos;ve unlocked.
        </Card>
      ) : (
        <div className="mt-6 space-y-3">
          {convos.map((c) => (
            <button key={c.id} type="button" onClick={() => setOpen(c)} className="block w-full text-left">
              <Card className="flex items-center justify-between gap-3 transition-colors hover:border-accent">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="truncate font-medium">{c.counterpartyName ?? "Conversation"}</span>
                    <Badge tone={c.role === "customer" ? "accent" : "neutral"}>{c.role === "customer" ? "You hired / quoting" : "Lead"}</Badge>
                    {!!c.unreadCount && <Badge tone="green">{c.unreadCount} new</Badge>}
                  </div>
                  <p className="mt-1 truncate text-sm text-fg-muted">
                    {c.requestTitle ? `${c.requestTitle} · ` : ""}
                    {c.lastMessage ? `${c.lastMessage.fromMe ? "You: " : ""}${c.lastMessage.body}` : "No messages yet"}
                  </p>
                </div>
                <MessageCircle className="h-5 w-5 shrink-0 text-fg-muted" />
              </Card>
            </button>
          ))}
        </div>
      )}

      {open && (
        <Chat
          conversationId={open.id}
          title={open.counterpartyName ?? open.requestTitle ?? "Messages"}
          onClose={() => {
            setOpen(null);
            load();
          }}
        />
      )}
    </main>
  );
}
