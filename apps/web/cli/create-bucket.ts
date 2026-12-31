// Creates the local bucket if it is missing. Test and production buckets are created with the host's own tools.
import { CreateBucketCommand, S3Client } from "@aws-sdk/client-s3";

const { STORAGE_ENDPOINT, STORAGE_REGION, STORAGE_BUCKET, STORAGE_KEY_ID, STORAGE_SECRET } = process.env;
const client = new S3Client({
  endpoint: STORAGE_ENDPOINT,
  region: STORAGE_REGION,
  forcePathStyle: true,
  credentials: { accessKeyId: STORAGE_KEY_ID!, secretAccessKey: STORAGE_SECRET! },
  maxAttempts: 10,
});
await client.send(new CreateBucketCommand({ Bucket: STORAGE_BUCKET })).catch((error: Error) => {
  if (!/BucketAlready/.test(error.name)) throw error;
});
console.log("Bucket ready.");
