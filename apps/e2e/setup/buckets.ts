import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  CreateBucketCommand,
  DeleteObjectsCommand,
  paginateListObjectsV2,
  PutBucketCorsCommand,
  PutBucketPolicyCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { ROOT } from '../../../scripts/local-db.mjs';
import { assertE2eName, assertLocalhost } from './guard.ts';
import { assertLockHeld } from './lock.ts';
import { STORAGE, WEB_URL } from './settings.ts';

/** The rules the dev buckets get (docker-compose.yml, `createbuckets`), so the two can't differ in anything but names. */
const dockerFile = (name: string) => JSON.parse(readFileSync(join(ROOT, 'docker', name), 'utf8'));

export function storageClient(): S3Client {
  assertLocalhost(STORAGE.endpoint);
  return new S3Client({
    endpoint: STORAGE.endpoint,
    region: STORAGE.region,
    forcePathStyle: true,
    credentials: { accessKeyId: STORAGE.accessKey, secretAccessKey: STORAGE.secretKey },
  });
}

export async function prepareBuckets(): Promise<void> {
  const client = storageClient();
  for (const bucket of [STORAGE.bucket, STORAGE.publicBucket]) await createOrEmpty(client, bucket);

  const { CORSRules } = dockerFile('rustfs-cors.json');
  await client.send(
    new PutBucketCorsCommand({
      Bucket: STORAGE.bucket,
      CORSConfiguration: { CORSRules: CORSRules.map((rule: object) => ({ ...rule, AllowedOrigins: [WEB_URL] })) },
    }),
  );
  const policy = dockerFile('rustfs-public-policy.json');
  for (const statement of policy.Statement) statement.Resource = `arn:aws:s3:::${STORAGE.publicBucket}/*`;
  await client.send(new PutBucketPolicyCommand({ Bucket: STORAGE.publicBucket, Policy: JSON.stringify(policy) }));
  client.destroy();
}

async function createOrEmpty(client: S3Client, bucket: string): Promise<void> {
  assertE2eName(bucket);
  assertLockHeld();
  try {
    await client.send(new CreateBucketCommand({ Bucket: bucket }));
  } catch (error) {
    if (!['BucketAlreadyOwnedByYou', 'BucketAlreadyExists'].includes((error as Error).name)) throw error;
  }
  for await (const page of paginateListObjectsV2({ client }, { Bucket: bucket })) {
    const objects = (page.Contents ?? []).map(({ Key }) => ({ Key }));
    if (objects.length) await client.send(new DeleteObjectsCommand({ Bucket: bucket, Delete: { Objects: objects } }));
  }
}
