// R2 media access. The API never holds the bytes: it hands the browser a
// short-lived presigned URL and the browser PUTs straight to R2 (and GETs for
// thumbnails). The bucket stays private; only these presigned URLs reach it.
//
// requestChecksumCalculation: "WHEN_REQUIRED" (org checklist) — the AWS SDK v3
// otherwise adds a CRC32 trailer header that R2's presigned PUT rejects.

import { DeleteObjectsCommand, GetObjectCommand, ListObjectsV2Command, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { env } from "../env.js";

const PUT_EXPIRY_SECONDS = 5 * 60; // ~5 min to start+finish an upload.
const GET_EXPIRY_SECONDS = 10 * 60; // ~10 min to render a thumbnail.

export const r2 = new S3Client({
  region: "auto",
  endpoint: env.R2_ENDPOINT,
  credentials: {
    accessKeyId: env.R2_ACCESS_KEY_ID,
    secretAccessKey: env.R2_SECRET_ACCESS_KEY,
  },
  // Only emit the content checksum when the operation actually needs it — R2's
  // presigned PUT trips over the SDK's default always-on CRC32 trailer.
  requestChecksumCalculation: "WHEN_REQUIRED",
});

/** A presigned PUT so the browser can upload one object directly to R2. */
export function presignPut(key: string, contentType: string): Promise<string> {
  return getSignedUrl(
    r2,
    new PutObjectCommand({ Bucket: env.R2_BUCKET, Key: key, ContentType: contentType }),
    { expiresIn: PUT_EXPIRY_SECONDS },
  );
}

/** A presigned GET so the browser can fetch a private object (thumbnail). */
export function presignGet(key: string): Promise<string> {
  return getSignedUrl(r2, new GetObjectCommand({ Bucket: env.R2_BUCKET, Key: key }), {
    expiresIn: GET_EXPIRY_SECONDS,
  });
}

/** Deletes every file a user uploaded (keys are `<purpose>/<userId>/...`). For account deletion. */
export async function deleteUserUploads(userId: string): Promise<void> {
  for (const purpose of ["portfolio", "job", "kyc"]) {
    for (;;) {
      const page = await r2.send(new ListObjectsV2Command({ Bucket: env.R2_BUCKET, Prefix: `${purpose}/${userId}/` }));
      const objects = (page.Contents ?? []).flatMap((o) => (o.Key ? [{ Key: o.Key }] : []));
      if (objects.length === 0) break;
      const res = await r2.send(new DeleteObjectsCommand({ Bucket: env.R2_BUCKET, Delete: { Objects: objects, Quiet: true } }));
      if (res.Errors?.length) throw new Error(`R2 refused to delete ${res.Errors.length} object(s)`);
    }
  }
}
