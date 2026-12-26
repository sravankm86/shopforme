import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

let _client: S3Client | null = null;

function getR2Client(): S3Client {
  if (!_client) {
    const accountId = process.env.R2_ACCOUNT_ID;
    const accessKeyId = process.env.R2_ACCESS_KEY_ID;
    const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
    if (!accountId || !accessKeyId || !secretAccessKey) {
      throw new Error('Cloudflare R2 credentials are not configured.');
    }
    _client = new S3Client({
      region: 'auto',
      endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
      credentials: { accessKeyId, secretAccessKey },
    });
  }
  return _client;
}

function getBucket(): string {
  return process.env.R2_BUCKET_NAME || 'shopforme-media';
}

/** Private short-lived read URL (default 1 hour). Never use public buckets for wardrobe/reference photos. */
export async function signReadUrl(objectKey: string, expiresInSeconds = 3600): Promise<string> {
  return getSignedUrl(
    getR2Client(),
    new GetObjectCommand({ Bucket: getBucket(), Key: objectKey }),
    { expiresIn: expiresInSeconds },
  );
}

/** Private short-lived direct browser upload URL (default 10 minutes). */
export async function signUploadUrl(
  objectKey: string,
  contentType: string,
  expiresInSeconds = 600,
): Promise<string> {
  return getSignedUrl(
    getR2Client(),
    new PutObjectCommand({ Bucket: getBucket(), Key: objectKey, ContentType: contentType }),
    { expiresIn: expiresInSeconds },
  );
}

/** Server-side download of a private R2 object (used by Inngest try-on agent). */
export async function getObjectBuffer(objectKey: string): Promise<{ buffer: Buffer; mimeType: string }> {
  const res = await getR2Client().send(
    new GetObjectCommand({ Bucket: getBucket(), Key: objectKey }),
  );
  if (!res.Body) throw new Error(`Empty R2 object: ${objectKey}`);
  const bytes = await res.Body.transformToByteArray();
  return {
    buffer: Buffer.from(bytes),
    mimeType: res.ContentType || 'image/jpeg',
  };
}

/** Server-side upload of generated media directly into private R2. */
export async function putObjectBuffer(
  objectKey: string,
  body: Buffer,
  contentType: string,
): Promise<void> {
  await getR2Client().send(
    new PutObjectCommand({
      Bucket: getBucket(),
      Key: objectKey,
      Body: body,
      ContentType: contentType,
    }),
  );
}


/** True when a private R2 object exists (used to reuse generated thumbnails). */
export async function objectExists(objectKey: string): Promise<boolean> {
  try {
    await getR2Client().send(new HeadObjectCommand({ Bucket: getBucket(), Key: objectKey }));
    return true;
  } catch (e) {
    const status = (e as { $metadata?: { httpStatusCode?: number } })?.$metadata?.httpStatusCode;
    if (status === 404 || (e as { name?: string })?.name === 'NotFound') return false;
    throw e;
  }
}

/** Removes a private R2 object. Missing objects are fine (R2 answers 204 either way). */
export async function deleteObject(objectKey: string): Promise<void> {
  await getR2Client().send(new DeleteObjectCommand({ Bucket: getBucket(), Key: objectKey }));
}
