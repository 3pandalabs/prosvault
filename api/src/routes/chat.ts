import { and, asc, eq, gt, sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { requireAuth } from "../auth/plugin.js";
import { db } from "../db/index.js";
import type { Tx } from "../db/index.js";
import { conversations, leads, messages, proProfiles, serviceRequests, users } from "../db/schema.js";
import { blockedEitherWay, blockState } from "../lib/blocks.js";
import { conflict, notFound } from "../lib/errors.js";
import { messageSnippet, notifyNewMessage } from "../lib/notify.js";
import { chargeLeadOnResponse } from "../lib/leadCharge.js";
import { proByUser } from "../lib/pros.js";

const UUID = z.string().uuid();
const MESSAGE_PAGE = 200;

type ConversationRow = typeof conversations.$inferSelect;
type Role = "customer" | "pro";

function roleOf(c: ConversationRow, userId: string): Role | null {
  if (c.customerId === userId) return "customer";
  if (c.proUserId === userId) return "pro";
  return null;
}

// Load a conversation and the caller's role in it, 404 if they aren't a party
// (no existence oracle for threads you're not in). Optionally FOR UPDATE.
async function conversationFor(
  conn: typeof db | Tx,
  id: string,
  userId: string,
  lock = false,
): Promise<{ conversation: ConversationRow; role: Role }> {
  const q = conn.select().from(conversations).where(eq(conversations.id, id)).limit(1);
  const [c] = lock ? await q.for("update") : await q;
  const role = c ? roleOf(c, userId) : null;
  if (!c || !role) throw notFound("conversation");
  return { conversation: c, role };
}

function lastReadSeq(c: ConversationRow, role: Role): number {
  return role === "customer" ? c.customerLastReadSeq : c.proLastReadSeq;
}

export async function chatRoutes(fastify: FastifyInstance) {
  const app = fastify.withTypeProvider<ZodTypeProvider>();

  // Start (or return, idempotently) the thread between a request's customer and
  // a specific pro. A pro may open it on a request whose lead they've unlocked;
  // the customer may open it toward any pro that has unlocked their request.
  app.post(
    "/requests/:id/conversation",
    { preHandler: requireAuth, schema: { params: z.object({ id: UUID }), body: z.object({ proId: UUID.optional() }).optional() } },
    async (req, reply) => {
      const [r] = await db.select().from(serviceRequests).where(eq(serviceRequests.id, req.params.id)).limit(1);
      if (!r) throw notFound("request");

      // Resolve which pro this thread is with and the caller's role.
      let proId: string;
      if (r.customerId === req.userId) {
        proId = req.body?.proId ?? "";
        if (!proId) throw notFound("pro"); // customer must name a pro
      } else {
        const pro = await proByUser(req.userId!);
        if (!pro) throw notFound("request"); // not the customer, not a pro party
        proId = pro.id;
        if (req.body?.proId && req.body.proId !== pro.id) throw notFound("request");
      }

      const [pro] = await db
        .select({ id: proProfiles.id, userId: proProfiles.userId })
        .from(proProfiles)
        .where(eq(proProfiles.id, proId))
        .limit(1);
      if (!pro) throw notFound("pro");
      if (pro.userId === r.customerId) throw conflict("cannot_message_self");

      // A conversation only exists once the pro has engaged: an unlocked lead.
      const [lead] = await db
        .select({ status: leads.status })
        .from(leads)
        .where(and(eq(leads.requestId, r.id), eq(leads.proId, pro.id)))
        .limit(1);
      if (!lead || lead.status !== "unlocked") throw conflict("unlock_lead_first");

      // A blocked pair can still open (and report from) a thread they already have,
      // but can't start a new one.
      if (await blockedEitherWay(r.customerId, pro.userId)) {
        const [existing] = await db
          .select({ id: conversations.id })
          .from(conversations)
          .where(and(eq(conversations.requestId, r.id), eq(conversations.proId, pro.id)))
          .limit(1);
        if (!existing) throw conflict("user_unavailable");
      }

      const conversation = await db.transaction(async (tx) => {
        await tx
          .insert(conversations)
          .values({ requestId: r.id, proId: pro.id, customerId: r.customerId, proUserId: pro.userId })
          .onConflictDoNothing({ target: [conversations.requestId, conversations.proId] });
        const [c] = await tx
          .select()
          .from(conversations)
          .where(and(eq(conversations.requestId, r.id), eq(conversations.proId, pro.id)))
          .limit(1);
        return c;
      });

      return reply.code(201).send({ conversation: conversationSummary(conversation, roleOf(conversation, req.userId!)!) });
    },
  );

  // The caller's conversations (either side), newest activity first, each with
  // its last message, the counterparty's name, and the caller's unread count.
  app.get("/conversations", { preHandler: requireAuth }, async (req) => {
    const uid = req.userId!;
    const rows = await db
      .select({
        c: conversations,
        requestTitle: serviceRequests.title,
        requestStatus: serviceRequests.status,
        businessName: proProfiles.businessName,
        customerName: users.displayName,
        lastBody: sql<string | null>`(select m.body from ${messages} m where m.conversation_id = ${conversations.id} order by m.seq desc limit 1)`,
        lastSeq: sql<number | null>`(select m.seq from ${messages} m where m.conversation_id = ${conversations.id} order by m.seq desc limit 1)`,
        lastSenderId: sql<string | null>`(select m.sender_id from ${messages} m where m.conversation_id = ${conversations.id} order by m.seq desc limit 1)`,
        unread: sql<number>`(select count(*)::int from ${messages} m where m.conversation_id = ${conversations.id}
          and m.seq > (case when ${conversations.customerId} = ${uid} then ${conversations.customerLastReadSeq} else ${conversations.proLastReadSeq} end)
          and m.sender_id <> ${uid})`,
      })
      .from(conversations)
      .innerJoin(serviceRequests, eq(serviceRequests.id, conversations.requestId))
      .innerJoin(proProfiles, eq(proProfiles.id, conversations.proId))
      .innerJoin(users, eq(users.id, conversations.customerId))
      .where(sql`${conversations.customerId} = ${uid} or ${conversations.proUserId} = ${uid}`)
      .orderBy(sql`${conversations.lastMessageAt} desc nulls last`)
      .limit(100);

    return {
      conversations: rows.map((x) => {
        const role = roleOf(x.c, uid)!;
        return {
          ...conversationSummary(x.c, role),
          requestTitle: x.requestTitle,
          requestStatus: x.requestStatus,
          counterpartyName: role === "customer" ? x.businessName : x.customerName,
          unreadCount: Number(x.unread),
          lastMessage:
            x.lastSeq != null
              ? { body: x.lastBody ?? "", seq: Number(x.lastSeq), fromMe: x.lastSenderId === uid }
              : null,
        };
      }),
    };
  });

  // Messages in a thread, ascending, paged by `after` (exclusive seq cursor).
  app.get(
    "/conversations/:id/messages",
    { preHandler: requireAuth, schema: { params: z.object({ id: UUID }), querystring: z.object({ after: z.coerce.number().int().min(0).optional() }) } },
    async (req) => {
      const { conversation, role } = await conversationFor(db, req.params.id, req.userId!);
      const conds = [eq(messages.conversationId, conversation.id)];
      if (req.query.after !== undefined) conds.push(gt(messages.seq, req.query.after));
      const rows = await db
        .select({ id: messages.id, seq: messages.seq, senderId: messages.senderId, body: messages.body, createdAt: messages.createdAt })
        .from(messages)
        .where(and(...conds))
        .orderBy(asc(messages.seq))
        .limit(MESSAGE_PAGE);
      return {
        messages: rows.map((m) => ({
          id: m.id,
          seq: m.seq,
          fromMe: m.senderId === req.userId,
          body: m.body,
          createdAt: m.createdAt.toISOString(),
        })),
        myLastReadSeq: lastReadSeq(conversation, role),
        ...(await blockState(req.userId!, role === "customer" ? conversation.proUserId : conversation.customerId)),
      };
    },
  );

  // Post a message. Locks the thread row, appends, bumps lastMessageAt and
  // advances the sender's own read cursor to the new message.
  app.post(
    "/conversations/:id/messages",
    { preHandler: requireAuth, schema: { params: z.object({ id: UUID }), body: z.object({ body: z.string().trim().min(1).max(2000) }) } },
    async (req, reply) => {
      const result = await db.transaction(async (tx) => {
        const { conversation, role } = await conversationFor(tx, req.params.id, req.userId!, true);
        if (await blockedEitherWay(conversation.customerId, conversation.proUserId, tx)) throw conflict("user_unavailable");
        const [m] = await tx
          .insert(messages)
          .values({ conversationId: conversation.id, senderId: req.userId!, body: req.body.body })
          .returning({ id: messages.id, seq: messages.seq, createdAt: messages.createdAt });
        const readCol = role === "customer" ? { customerLastReadSeq: m.seq } : { proLastReadSeq: m.seq };
        await tx
          .update(conversations)
          .set({ lastMessageAt: sql`now()`, ...readCol })
          .where(eq(conversations.id, conversation.id));
        return { message: m, conversation, role };
      });

      // Fire-and-forget: notify the OTHER party (throttled to 1 per 15 min each).
      notifyNewMessage(
        {
          conversationId: result.conversation.id,
          requestId: result.conversation.requestId,
          customerId: result.conversation.customerId,
          proUserId: result.conversation.proUserId,
          senderRole: result.role,
          snippet: messageSnippet(req.body.body),
        },
        (m) => req.log.info({ conversationId: result.conversation.id }, m),
      );

      // A2: a CUSTOMER message is a customer response → charge the pro's lead on
      // this (request, pro), deferred + non-blocking. Pro messages never charge.
      if (result.role === "customer") {
        void db
          .select({ id: leads.id })
          .from(leads)
          .where(and(eq(leads.requestId, result.conversation.requestId), eq(leads.proId, result.conversation.proId)))
          .limit(1)
          .then(([lead]) => {
            if (lead) chargeLeadOnResponse(lead.id, (m) => req.log.info({ leadId: lead.id }, m));
          })
          .catch((err) => req.log.info({ err: String(err) }, "lead charge lookup failed"));
      }

      const msg = result.message;
      return reply.code(201).send({
        message: { id: msg.id, seq: msg.seq, fromMe: true, body: req.body.body, createdAt: msg.createdAt.toISOString() },
      });
    },
  );

  // Advance the caller's read cursor (monotonic — never moves backwards).
  app.post(
    "/conversations/:id/read",
    { preHandler: requireAuth, schema: { params: z.object({ id: UUID }), body: z.object({ seq: z.number().int().min(0) }) } },
    async (req) => {
      const { conversation, role } = await conversationFor(db, req.params.id, req.userId!);
      const col = role === "customer" ? conversations.customerLastReadSeq : conversations.proLastReadSeq;
      await db
        .update(conversations)
        .set(role === "customer" ? { customerLastReadSeq: req.body.seq } : { proLastReadSeq: req.body.seq })
        .where(and(eq(conversations.id, conversation.id), sql`${col} < ${req.body.seq}`));
      return { ok: true, lastReadSeq: Math.max(lastReadSeq(conversation, role), req.body.seq) };
    },
  );
}

function conversationSummary(c: ConversationRow, role: Role) {
  return {
    id: c.id,
    requestId: c.requestId,
    proId: c.proId,
    role,
    lastMessageAt: c.lastMessageAt ? c.lastMessageAt.toISOString() : null,
    createdAt: c.createdAt.toISOString(),
    myLastReadSeq: lastReadSeq(c, role),
  };
}
