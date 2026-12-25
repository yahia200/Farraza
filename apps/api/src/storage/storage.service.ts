import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  NoSuchKey,
  type GetObjectCommandInput,
  type GetObjectCommandOutput,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import {
  attachmentDisposition,
  buildObjectKey,
  inlineDisposition,
  UPLOAD_URL_TTL_SECONDS,
  DOWNLOAD_URL_TTL_SECONDS,
  viewUrlTtlSeconds,
  type PresignedUpload,
  type UploadDeclaration,
  type UploadTarget,
} from './storage.js';

/**
 * How long one attempt may wait for the bucket, in milliseconds. The client has no limit of its own,
 * and it makes three attempts, so a call the bucket never answers fails within about 30 seconds.
 * Presigning sends nothing, so these do not apply to it. A call that runs out throws `TimeoutError`: it says nothing about the
 * file, so callers must never treat it as a missing or bad one.
 *
 * - `requestTimeout` stops counting once the response headers arrive; `socketTimeout` (silence on
 *   the connection) also covers a body that stops halfway. That read is not tried again.
 * - Without `throwOnRequestTimeout` a slow request only logs a warning.
 *
 * Docs: `NodeHttpHandlerOptions` in
 * node_modules/.pnpm/@smithy+types@4.21.0/node_modules/@smithy/types/dist-types/http/httpHandlerInitialization.d.ts
 */
const STORAGE_TIME_LIMITS = {
  connectionTimeout: 3000,
  requestTimeout: 10_000,
  socketTimeout: 5000,
  throwOnRequestTimeout: true,
};

@Injectable()
export class StorageService {
  private readonly client: S3Client;
  private readonly bucket: string;
  /** The bucket anyone can read from, one object at a time: company logos only (ADR-0009). */
  private readonly publicBucket: string;

  constructor(config: ConfigService) {
    this.bucket = config.getOrThrow<string>('S3_BUCKET');
    this.publicBucket = config.getOrThrow<string>('S3_PUBLIC_BUCKET');
    this.client = new S3Client({
      endpoint: config.getOrThrow<string>('S3_ENDPOINT'),
      region: config.getOrThrow<string>('S3_REGION'),
      // RustFS/MinIO need path-style URLs (endpoint/bucket), not the AWS
      // default virtual-host style (bucket.endpoint). Configurable so a real
      // AWS deployment can turn it off.
      forcePathStyle: config.get<string>('S3_FORCE_PATH_STYLE', 'true') !== 'false',
      // The default (WHEN_SUPPORTED) puts a CRC32 of an empty body into a presigned PUT's query
      // string, which a bucket that checks it would then reject for the real bytes. Only the
      // browser has the bytes, so don't ask for a checksum at all.
      requestChecksumCalculation: 'WHEN_REQUIRED',
      requestHandler: STORAGE_TIME_LIMITS,
      credentials: {
        accessKeyId: config.getOrThrow<string>('S3_ACCESS_KEY'),
        secretAccessKey: config.getOrThrow<string>('S3_SECRET_KEY'),
      },
    });
  }

  /**
   * Mints a presigned PUT URL for the browser to upload a file directly to the
   * bucket. Returns the URL and the object key to persist on the file's row.
   *
   * The content type and length are signed: the browser must send exactly these
   * headers, or the bucket answers 403 SignatureDoesNotMatch (verified against
   * RustFS, see docs/db-schema.md). The presigner never signs `content-type` on
   * its own, so it is named in `signableHeaders`; `content-length` is signed
   * because `ContentLength` is set.
   * Docs: apps/api/node_modules/@aws-sdk/s3-request-presigner/README.md
   * ("Get Presigned URL with headers that should be signed").
   */
  async createUpload(
    target: UploadTarget,
    declared: UploadDeclaration,
  ): Promise<PresignedUpload> {
    const key = buildObjectKey(target);
    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: key,
      ContentType: declared.contentType,
      ContentLength: declared.sizeBytes,
    });
    const url = await getSignedUrl(this.client, command, {
      expiresIn: UPLOAD_URL_TTL_SECONDS,
      signableHeaders: new Set(['content-type', 'content-length']),
    });
    return { key, url };
  }

  // The next two methods (readLeadingBytes, deleteObject) verify and clean up uploaded objects.
  // They are server-side calls with the API's own credentials; nothing is presigned. Docs:
  // apps/api/node_modules/@aws-sdk/client-s3/dist-types/commands/
  // {GetObjectCommand,DeleteObjectCommand}.d.ts

  /**
   * The first `length` bytes of the object (fewer if it is shorter) and the size of the whole
   * object, or null if there is no such object. One ranged GET answers both, so a large file is
   * never downloaded whole and no separate HeadObject is needed: a partial response names the total
   * in `Content-Range` (`bytes 0-9/43`; GetObjectCommand.d.ts, "To retrieve a byte range of an
   * object"). R2 honours `Range` on GetObject (https://developers.cloudflare.com/r2/api/s3/api/)
   * and answers 206 with that header (R2 release notes, 2022-11-17 and 2022-09-27:
   * https://developers.cloudflare.com/r2/platform/release-notes/).
   *
   * A missing key is a `NoSuchKey` error. A range on an empty object cannot be satisfied
   * (`InvalidRange`, 416: https://developers.cloudflare.com/r2/api/error-codes/), so that one means
   * a size of zero. Anything else is thrown, so an unreachable bucket still surfaces as a failure.
   *
   * `STORAGE_TIME_LIMITS` ends a body that goes silent, but not one that keeps trickling in, and
   * counts each call on its own. So a caller that asks for a lot, or makes several calls, passes a
   * `limit`: when it fires, the read is cut off and throws.
   * Docs: `HttpHandlerOptions.abortSignal` in
   * node_modules/.pnpm/@smithy+types@4.21.0/node_modules/@smithy/types/dist-types/http.d.ts
   */
  async readLeadingBytes(
    key: string,
    length: number,
    limit?: AbortSignal,
  ): Promise<{ bytes: Uint8Array; sizeBytes: number } | null> {
    try {
      const response = await this.client.send(
        new GetObjectCommand({
          Bucket: this.bucket,
          Key: key,
          Range: `bytes=0-${length - 1}`,
        }),
        { abortSignal: limit },
      );
      const bytes = (await response.Body?.transformToByteArray()) ?? new Uint8Array(0);
      return { bytes, sizeBytes: totalSize(response) };
    } catch (error) {
      if (error instanceof NoSuchKey) return null;
      if (error instanceof Error && error.name === 'InvalidRange') {
        return { bytes: new Uint8Array(0), sizeBytes: 0 };
      }
      throw error;
    }
  }

  /** Deletes the object. Deleting a key that is already gone is not an error in S3. */
  async deleteObject(key: string): Promise<void> {
    await this.client.send(
      new DeleteObjectCommand({ Bucket: this.bucket, Key: key }),
    );
  }

  // The public bucket (ADR-0009). Only the API writes to it, with its own credentials; browsers
  // read from it at S3_PUBLIC_URL.

  /**
   * Writes `bytes` under `key`, over whatever was there. `CacheControl` lets browsers keep it for a
   * year: the address carries the upload time, so a new upload is a new URL. Docs:
   * `PutObjectRequest` (`Body`, `ContentType`, `CacheControl`) in
   * apps/api/node_modules/@aws-sdk/client-s3/dist-types/models/models_0.d.ts.
   */
  async putPublicObject(key: string, bytes: Uint8Array, contentType: string): Promise<void> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.publicBucket,
        Key: key,
        Body: bytes,
        ContentType: contentType,
        CacheControl: 'public, max-age=31536000, immutable',
      }),
    );
  }

  async deletePublicObject(key: string): Promise<void> {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.publicBucket, Key: key }));
  }

  /**
   * Mints a presigned GET URL that downloads a file under the applicant's original file name.
   *
   * `ResponseContentDisposition` asks the bucket to answer with that `Content-Disposition` header
   * (an attachment, so the file is never rendered on the bucket's origin); it is part of the signed
   * query string, so it can't be changed in transit. Docs: `GetObjectRequest.ResponseContentDisposition`
   * in apps/api/node_modules/@aws-sdk/client-s3/dist-types/models/models_0.d.ts.
   */
  async createDownloadUrl(key: string, originalName: string): Promise<string> {
    return this.presignGet(
      key,
      { ResponseContentDisposition: attachmentDisposition(originalName) },
      DOWNLOAD_URL_TTL_SECONDS,
    );
  }

  // --- Inline viewing (ticket 06) ---

  /**
   * Mints a presigned GET URL for showing a file in the candidate sheet: an `inline` disposition
   * and a forced `Content-Type`.
   *
   * Both are signed query overrides (`ResponseContentDisposition`, `ResponseContentType`; see
   * `GetObjectRequest` in apps/api/node_modules/@aws-sdk/client-s3/dist-types/models/models_0.d.ts),
   * so the bucket answers with the type the caller passes, whatever metadata the object was
   * uploaded with, and it can't be changed in transit. The caller must pass only a type from the
   * preview allowlist (`previewKindOf` in `@repo/shared`): an inline response of `text/html` would
   * render as a page on the bucket's origin. The link lasts `viewUrlTtlSeconds(contentType)`.
   */
  async createViewUrl(key: string, originalName: string, contentType: string): Promise<string> {
    return this.presignGet(
      key,
      {
        ResponseContentDisposition: inlineDisposition(originalName),
        ResponseContentType: contentType,
      },
      viewUrlTtlSeconds(contentType),
    );
  }

  /** A presigned GET for `key` that lasts `expiresIn` seconds, with the given signed response overrides. */
  private presignGet(
    key: string,
    overrides: Pick<GetObjectCommandInput, 'ResponseContentDisposition' | 'ResponseContentType'>,
    expiresIn: number,
  ): Promise<string> {
    const command = new GetObjectCommand({ Bucket: this.bucket, Key: key, ...overrides });
    return getSignedUrl(this.client, command, { expiresIn });
  }
}

/**
 * The size of the whole object behind a GET response: the number after the slash in `Content-Range`,
 * or, for a response that is not partial (no such header), the length of what was sent. A header
 * with no size is thrown rather than guessed, because a wrong size would get the upload deleted.
 */
function totalSize({ ContentRange, ContentLength }: GetObjectCommandOutput): number {
  if (ContentRange === undefined) return ContentLength ?? 0;
  const total = /\/(\d+)$/.exec(ContentRange)?.[1];
  if (total === undefined) throw new Error(`Unexpected Content-Range: ${ContentRange}`);
  return Number(total);
}
