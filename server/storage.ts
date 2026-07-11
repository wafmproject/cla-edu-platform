// Direct S3 (or any S3-compatible: Cloudflare R2, Backblaze B2, etc.) storage.
// Replaces the former Manus "forge" presign proxy — same public interface
// (storagePut / storageGet / storageGetSignedUrl) so callers are unaffected.

import { S3Client, PutObjectCommand, GetObjectCommand, HeadObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { randomUUID } from "crypto";
import { ENV } from "./_core/env";

let _client: S3Client | null = null;

function getClient(): S3Client {
  if (_client) return _client;
  if (!ENV.s3Bucket || !ENV.s3AccessKeyId || !ENV.s3SecretAccessKey) {
    throw new Error(
      "Storage config missing: set S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY (and S3_ENDPOINT + S3_REGION if not using AWS)"
    );
  }
  _client = new S3Client({
    region: ENV.s3Region,
    endpoint: ENV.s3Endpoint || undefined,
    credentials: {
      accessKeyId: ENV.s3AccessKeyId,
      secretAccessKey: ENV.s3SecretAccessKey,
    },
  });
  return _client;
}

function normalizeKey(relKey: string): string {
  return relKey.replace(/^\/+/, "");
}

function appendHashSuffix(relKey: string): string {
  const hash = randomUUID().replace(/-/g, "").slice(0, 8);
  const lastDot = relKey.lastIndexOf(".");
  if (lastDot === -1) return `${relKey}_${hash}`;
  return `${relKey.slice(0, lastDot)}_${hash}${relKey.slice(lastDot)}`;
}

export async function storagePut(
  relKey: string,
  data: Buffer | Uint8Array | string,
  contentType = "application/octet-stream",
  options: { deterministic?: boolean } = {}
): Promise<{ key: string; url: string }> {
  const client = getClient();
  // By default, append a random suffix so uploads never collide. Pass
  // { deterministic: true } when the key itself is meant to be a stable,
  // reusable cache key (e.g. lesson narration audio) — combine with
  // storageExists() first to actually skip regenerating unchanged content.
  const key = options.deterministic ? normalizeKey(relKey) : appendHashSuffix(normalizeKey(relKey));

  const body = typeof data === "string" ? Buffer.from(data) : Buffer.from(data);

  await client.send(
    new PutObjectCommand({
      Bucket: ENV.s3Bucket,
      Key: key,
      Body: body,
      ContentType: contentType,
    })
  );

  return { key, url: `/storage/${key}` };
}

/** Checks whether an object already exists at this key, without downloading it. */
export async function storageExists(relKey: string): Promise<boolean> {
  const client = getClient();
  const key = normalizeKey(relKey);
  try {
    await client.send(new HeadObjectCommand({ Bucket: ENV.s3Bucket, Key: key }));
    return true;
  } catch {
    return false;
  }
}

export async function storageGet(relKey: string): Promise<{ key: string; url: string }> {
  const key = normalizeKey(relKey);
  return { key, url: `/storage/${key}` };
}

export async function storageGetSignedUrl(relKey: string): Promise<string> {
  const client = getClient();
  const key = normalizeKey(relKey);

  const command = new GetObjectCommand({ Bucket: ENV.s3Bucket, Key: key });
  return getSignedUrl(client, command, { expiresIn: 3600 });
}
