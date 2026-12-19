import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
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
