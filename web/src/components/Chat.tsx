"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, Send, X } from "lucide-react";
import { api, type ChatMessage, errorMessage } from "@/lib/api";
import { Alert, Button, Input } from "./ui";

// A chat panel (modal) reused wherever a customer and a pro talk about a job.
// Give it either a known `conversationId`, or `{ requestId, proId? }` to
// start/return the thread on open. Polls for new messages every ~5s while open
// and advances the read cursor so unread counts clear.

const POLL_MS = 5000;

export function Chat({
  conversationId,
  requestId,
  proId,
  title,
  onClose,
}: {
  conversationId?: string;
  requestId?: string;
  proId?: string;
  title?: string;
  onClose: () => void;
}) {
  const [convId, setConvId] = useState<string | null>(conversationId ?? null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState("");
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const lastSeqRef = useRef(0);
  const scrollRef = useRef<HTMLDivElement>(null);

  // Resolve the conversation (create/return) once on mount.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        let id = conversationId ?? null;
        if (!id && requestId) id = (await api.startConversation(requestId, proId)).conversation.id;
        if (!id) throw new Error("no_conversation");
        if (!cancelled) setConvId(id);
      } catch (e) {
        if (!cancelled) {
          setErr(errorMessage(e));
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [conversationId, requestId, proId]);

  const merge = useCallback((incoming: ChatMessage[]) => {
    if (incoming.length === 0) return;
    setMessages((prev) => {
      const seen = new Set(prev.map((m) => m.id));
      const fresh = incoming.filter((m) => !seen.has(m.id));
      return fresh.length ? [...prev, ...fresh] : prev;
    });
  }, []);

  // Poll messages while open.
  useEffect(() => {
    if (!convId) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    async function poll(initial: boolean) {
      try {
        const r = await api.conversationMessages(convId!, initial ? undefined : lastSeqRef.current || undefined);
        if (cancelled) return;
        if (initial) setMessages(r.messages);
        else merge(r.messages);
        const maxSeq = r.messages.reduce((m, x) => Math.max(m, x.seq), lastSeqRef.current);
        if (maxSeq > lastSeqRef.current) {
          lastSeqRef.current = maxSeq;
          void api.markConversationRead(convId!, maxSeq).catch(() => {});
        }
        setLoading(false);
      } catch (e) {
        if (!cancelled) {
          setErr(errorMessage(e));
          setLoading(false);
        }
      } finally {
        if (!cancelled) timer = setTimeout(() => void poll(false), POLL_MS);
      }
    }
    void poll(true);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [convId, merge]);

  // Keep the view pinned to the newest message.
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const body = text.trim();
    if (!convId || !body) return;
    setSending(true);
    setErr("");
    try {
      const r = await api.sendMessage(convId, body);
      merge([r.message]);
      lastSeqRef.current = Math.max(lastSeqRef.current, r.message.seq);
      void api.markConversationRead(convId, r.message.seq).catch(() => {});
      setText("");
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4" onClick={onClose}>
      <div
        className="flex h-[80vh] w-full max-w-md flex-col rounded-t-2xl border border-line bg-card shadow-xl sm:h-[70vh] sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <div className="min-w-0">
            <p className="truncate font-medium">{title ?? "Messages"}</p>
          </div>
          <button aria-label="Close" onClick={onClose} className="rounded-lg p-1 text-fg-muted hover:bg-bg-subtle">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div ref={scrollRef} className="flex-1 space-y-2 overflow-y-auto px-4 py-3">
          {loading ? (
            <div className="flex h-full items-center justify-center text-fg-muted">
              <Loader2 className="h-5 w-5 animate-spin" />
            </div>
          ) : messages.length === 0 ? (
            <p className="py-8 text-center text-sm text-fg-muted">No messages yet. Say hello.</p>
          ) : (
            messages.map((m) => (
              <div key={m.id} className={m.fromMe ? "flex justify-end" : "flex justify-start"}>
                <div
                  className={
                    m.fromMe
                      ? "max-w-[80%] rounded-2xl rounded-br-sm bg-accent px-3 py-2 text-sm text-accent-fg"
                      : "max-w-[80%] rounded-2xl rounded-bl-sm bg-bg-subtle px-3 py-2 text-sm text-fg"
                  }
                >
                  <p className="whitespace-pre-wrap break-words">{m.body}</p>
                  <p className={m.fromMe ? "mt-0.5 text-[10px] text-accent-fg/70" : "mt-0.5 text-[10px] text-fg-muted"}>
                    {new Date(m.createdAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
                  </p>
                </div>
              </div>
            ))
          )}
        </div>

        {err && <div className="px-4 pb-2"><Alert>{err}</Alert></div>}

        <form onSubmit={send} className="flex items-center gap-2 border-t border-line p-3">
          <Input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Type a message…"
            maxLength={2000}
            disabled={!convId || loading}
          />
          <Button type="submit" size="sm" loading={sending} disabled={!convId || !text.trim()}>
            <Send className="h-4 w-4" />
          </Button>
        </form>
      </div>
    </div>
  );
}
