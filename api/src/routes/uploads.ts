import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { requireAuth } from "../auth/plugin.js";
import { forbidden, invalid } from "../lib/errors.js";
import { presignGet, presignPut } from "../lib/r2.js";

// Media uploads are no-custody: the API only mints short-lived presigned URLs;
// the browser PUTs the bytes straight to R2 and GETs them back for thumbnails.
// Keys are always `<purpose>/<userId>/<uuid>.<ext>` so ownership is encoded in
// the key itself and a read can be authorised without a DB lookup.

const PURPOSES = ["portfolio", "job", "kyc"] as const;
type Purpose = (typeof PURPOSES)[number];

// Allowed (contentType -> extension) per purpose. Images everywhere; KYC also
// accepts a PDF scan of an ID. The ext the client asks for must match the type.
const IMAGE_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};
const KYC_EXT: Record<string, string> = { ...IMAGE_EXT, "application/pdf": "pdf" };

function allowedExt(purpose: Purpose, contentType: string): string | null {
  const table = purpose === "kyc" ? KYC_EXT : IMAGE_EXT;
  return table[contentType] ?? null;
}

export async function uploadRoutes(fastify: FastifyInstance) {
  const app = fastify.withTypeProvider<ZodTypeProvider>();

  // Mint a presigned PUT for one object. The caller uploads directly to R2.
  app.post(
    "/uploads/presign",
    {
      preHandler: requireAuth,
      schema: {
        body: z.object({
          purpose: z.enum(PURPOSES),
          contentType: z.string().trim().min(1).max(100),
          ext: z.string().trim().min(1).max(10).optional(),
        }),
      },
    },
    async (req) => {
      const { purpose, contentType } = req.body;
      const canonicalExt = allowedExt(purpose, contentType);
      if (!canonicalExt) throw invalid("unsupported_content_type");
      // Trust the content type for the extension (avoids a .exe named .jpg);
      // jpeg may legitimately arrive as jpg or jpeg.
      const requested = req.body.ext?.toLowerCase().replace(/[^a-z0-9]/g, "");
      const ext =
        requested && (requested === canonicalExt || (canonicalExt === "jpg" && requested === "jpeg"))
          ? requested
          : canonicalExt;

      const key = `${purpose}/${req.userId!}/${randomUUID()}.${ext}`;
      const uploadUrl = await presignPut(key, contentType);
      return { key, uploadUrl };
    },
  );

  // Mint a presigned GET for an object the caller is entitled to read. Portfolio
  // keys are public (they appear on public pro profiles); every other key is
  // readable only by the user whose id is in the key's owner segment.
  app.get(
    "/uploads/url",
    { preHandler: requireAuth, schema: { querystring: z.object({ key: z.string().trim().min(1).max(300) }) } },
    async (req) => {
      const { key } = req.query;
      const [purpose, ownerId] = key.split("/");
      const known = (PURPOSES as readonly string[]).includes(purpose);
      if (!known || !ownerId) throw forbidden("not_entitled");
      const entitled = purpose === "portfolio" || ownerId === req.userId;
      if (!entitled) throw forbidden("not_entitled");
      const url = await presignGet(key);
      return { url };
    },
  );

  // Public (no auth) image server for PORTFOLIO keys only. Portfolio photos are
  // inherently public — they are shown on public pro profiles and browse cards,
  // which can be viewed logged-out, so the authed GET above can't serve them.
  // We 302-redirect to a freshly presigned GET so it drops straight into an
  // `<img src>`. Only `portfolio/<userId>/...` keys are allowed; job/kyc keys
  // are rejected so nothing private ever leaks through this route.
  app.get(
    "/uploads/public",
    { schema: { querystring: z.object({ key: z.string().trim().min(1).max(300) }) } },
    async (req, reply) => {
      const { key } = req.query;
      const [purpose, ownerId] = key.split("/");
      if (purpose !== "portfolio" || !ownerId) throw forbidden("not_entitled");
      const url = await presignGet(key);
      return reply.redirect(url, 302);
    },
  );
}
