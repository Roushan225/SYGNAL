import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";

export function isS3Configured(): boolean {
  return Boolean(
    process.env.AWS_REGION?.trim() &&
      process.env.AWS_ACCESS_KEY_ID?.trim() &&
      process.env.AWS_SECRET_ACCESS_KEY?.trim() &&
      process.env.AWS_S3_BUCKET?.trim()
  );
}

function getS3Client(): { client: S3Client; bucket: string } {
  const region = process.env.AWS_REGION?.trim();
  const accessKeyId = process.env.AWS_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY?.trim();
  const bucket = process.env.AWS_S3_BUCKET?.trim();

  if (!region || !accessKeyId || !secretAccessKey || !bucket) {
    throw new Error(
      "Amazon S3 is not configured. Set AWS_REGION, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, and AWS_S3_BUCKET."
    );
  }

  return {
    bucket,
    client: new S3Client({
      region,
      credentials: { accessKeyId, secretAccessKey },
    }),
  };
}

export async function uploadClipToS3(params: {
  key: string;
  body: Buffer;
  contentType: string;
}): Promise<{ bucket: string; key: string }> {
  const { client, bucket } = getS3Client();
  await client.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: params.key,
      Body: params.body,
      ContentType: params.contentType,
    })
  );
  return { bucket, key: params.key };
}

export async function getClipFromS3(key: string): Promise<Buffer> {
  const { client, bucket } = getS3Client();
  const res = await client.send(
    new GetObjectCommand({
      Bucket: bucket,
      Key: key,
    })
  );
  if (!res.Body) {
    throw new Error("Empty S3 object body.");
  }
  const bytes = await res.Body.transformToByteArray();
  return Buffer.from(bytes);
}

export async function deleteClipFromS3(key: string): Promise<void> {
  const { client, bucket } = getS3Client();
  await client.send(
    new DeleteObjectCommand({
      Bucket: bucket,
      Key: key,
    })
  );
}

export async function checkS3Health(): Promise<{
  configured: boolean;
  connected: boolean;
  bucket: string | null;
  error: string | null;
}> {
  const bucket = process.env.AWS_S3_BUCKET?.trim() || null;
  if (!isS3Configured()) {
    return {
      configured: false,
      connected: false,
      bucket,
      error: "AWS S3 credentials or bucket are not configured.",
    };
  }
  try {
    const { client, bucket: b } = getS3Client();
    await client.send(new HeadBucketCommand({ Bucket: b }));
    return { configured: true, connected: true, bucket: b, error: null };
  } catch (err) {
    return {
      configured: true,
      connected: false,
      bucket,
      error: err instanceof Error ? err.message : "Failed to reach S3 bucket.",
    };
  }
}
