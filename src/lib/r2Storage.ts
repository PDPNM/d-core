import { S3Client, PutObjectCommand, ListObjectsV2Command, DeleteObjectsCommand } from "@aws-sdk/client-s3";
import crypto from "crypto";

let r2Client: S3Client | null = null;

function getR2Client(): S3Client | null {
  if (r2Client) return r2Client;
  const accountId = (process.env.R2_ACCOUNT_ID || process.env.CLOUDFLARE_ACCOUNT_ID || "").trim();
  const accessKeyId = (process.env.R2_ACCESS_KEY_ID || "").trim();
  const secretAccessKey = (process.env.R2_SECRET_ACCESS_KEY || "").trim();

  if (!accountId || !accessKeyId || !secretAccessKey) return null;

  r2Client = new S3Client({
    region: "auto",
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId, secretAccessKey },
  });
  return r2Client;
}

export function isR2Configured(): boolean {
  return Boolean(
    (process.env.R2_ACCOUNT_ID || process.env.CLOUDFLARE_ACCOUNT_ID) &&
      process.env.R2_BUCKET_NAME &&
      process.env.R2_PUBLIC_BASE_URL &&
      process.env.R2_ACCESS_KEY_ID &&
      process.env.R2_SECRET_ACCESS_KEY
  );
}

const userFolder = (userId: string) => userId.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 40) || "anon";

export async function deleteUserMedia(userId: string): Promise<void> {
  const client = getR2Client();
  const bucket = (process.env.R2_BUCKET_NAME || "").trim();
  if (!client || !bucket) return;

  for (const folder of ["images", "videos"]) {
    let more = true;
    while (more) {
      // Always list from the start: the previous batch has just been deleted.
      const page = await client.send(
        new ListObjectsV2Command({ Bucket: bucket, Prefix: `${folder}/${userFolder(userId)}/` })
      );
      const keys = (page.Contents || []).flatMap((o) => (o.Key ? [{ Key: o.Key }] : []));
      if (keys.length === 0) break;
      const res = await client.send(new DeleteObjectsCommand({ Bucket: bucket, Delete: { Objects: keys } }));
      if (res.Errors?.length) throw new Error("Some media files could not be deleted.");
      more = Boolean(page.IsTruncated);
    }
  }
}

export async function uploadMediaToR2(params: {
  buffer: Buffer;
  contentType: string;
  userId: string;
  folder: "images" | "videos";
}): Promise<string | null> {
  const client = getR2Client();
  const bucket = (process.env.R2_BUCKET_NAME || "").trim();
  const publicBase = (process.env.R2_PUBLIC_BASE_URL || "").replace(/\/$/, "");

  if (!client || !bucket || !publicBase) return null;

  const safeUser = userFolder(params.userId);
  const ext = params.contentType.includes("png")
    ? "png"
    : params.contentType.includes("webp")
    ? "webp"
    : params.contentType.includes("mp4")
    ? "mp4"
    : "jpg";

  const key = `${params.folder}/${safeUser}/${Date.now()}-${crypto.randomBytes(6).toString("hex")}.${ext}`;

  await client.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: params.buffer,
      ContentType: params.contentType,
      CacheControl: "public, max-age=31536000, immutable",
    })
  );

  return `${publicBase}/${key}`;
}
