import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";

function firstEnv(...names: string[]): string | undefined {
  for (const name of names) {
    const val = process.env[name]?.trim();
    if (val) return val;
  }
  return undefined;
}

function resolveS3Config() {
  const region = firstEnv("S3_REGION", "AHEAD_S3_REGION", "AWS_REGION");
  const bucket = firstEnv("S3_BUCKET", "AHEAD_S3_BUCKET", "AWS_S3_BUCKET");
  const explicitKeyId = firstEnv("S3_ACCESS_KEY_ID", "AHEAD_S3_ACCESS_KEY_ID");
  const explicitSecret = firstEnv("S3_SECRET_ACCESS_KEY", "AHEAD_S3_SECRET_ACCESS_KEY");

  // On AWS Amplify / Lambda, AWS_ACCESS_KEY_ID is a temporary STS key paired with AWS_SESSION_TOKEN.
  // Only use AWS_* static keys when explicit S3_* keys are absent and no STS session token is present.
  const awsKeyId = process.env.AWS_ACCESS_KEY_ID?.trim();
  const awsSecret = process.env.AWS_SECRET_ACCESS_KEY?.trim();
  const hasStsToken = Boolean(process.env.AWS_SESSION_TOKEN?.trim());

  const credentials =
    explicitKeyId && explicitSecret
      ? { accessKeyId: explicitKeyId, secretAccessKey: explicitSecret }
      : awsKeyId && awsSecret && !hasStsToken
      ? { accessKeyId: awsKeyId, secretAccessKey: awsSecret }
      : undefined;

  return { region, bucket, credentials, hasIamRole: hasStsToken };
}

export function isS3Configured(): boolean {
  const { region, bucket, credentials, hasIamRole } = resolveS3Config();
  return Boolean(region && bucket && (credentials || hasIamRole));
}

function getS3Client(): { client: S3Client; bucket: string } {
  const { region, bucket, credentials, hasIamRole } = resolveS3Config();

  if (!region || !bucket || (!credentials && !hasIamRole)) {
    throw new Error(
      "Amazon S3 is not configured. Set S3_REGION, S3_BUCKET, S3_ACCESS_KEY_ID, and S3_SECRET_ACCESS_KEY (or AWS_* locally)."
    );
  }

  return {
    bucket,
    client: new S3Client({
      region,
      ...(credentials ? { credentials } : {}),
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
  const { bucket } = resolveS3Config();
  const bucketName = bucket ?? null;
  if (!isS3Configured()) {
    return {
      configured: false,
      connected: false,
      bucket: bucketName,
      error: "AWS S3 credentials or bucket are not configured.",
    };
  }
  try {
    const { client, bucket: b } = getS3Client();
    await client.send(new HeadBucketCommand({ Bucket: b }));
    return { configured: true, connected: true, bucket: b, error: null };
  } catch (err) {
    const meta = err as {
      message?: string;
      $metadata?: { httpStatusCode?: number };
      $response?: { headers?: Record<string, string> };
    };
    const status = meta?.$metadata?.httpStatusCode;
    const actualRegion = meta?.$response?.headers?.["x-amz-bucket-region"];
    const detail =
      status === 301 && actualRegion
        ? `Bucket region mismatch (bucket is in ${actualRegion}).`
        : status
        ? `${meta?.message || "S3 error"} (HTTP ${status})`
        : err instanceof Error
        ? err.message
        : "Failed to reach S3 bucket.";
    return {
      configured: true,
      connected: false,
      bucket: bucketName,
      error: detail,
    };
  }
}
