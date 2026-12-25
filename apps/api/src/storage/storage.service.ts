import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  DeleteObjectCommand,
  NotFound,
  type GetObjectCommandInput,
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

  // The next three methods (headObject, readLeadingBytes, deleteObject) verify and clean up
  // uploaded objects. They are server-side calls with the API's own credentials; nothing is
  // presigned. Docs: apps/api/node_modules/@aws-sdk/client-s3/dist-types/commands/
  // {HeadObjectCommand,GetObjectCommand,DeleteObjectCommand}.d.ts

  /**
   * What the bucket holds under `key`: its size in bytes, or null if there is no such object.
   * HeadObject answers a missing key with a `NotFound` error (HeadObjectCommand.d.ts, "@throws");
   * that is the one error turned into null, so an unreachable bucket still surfaces as a failure.
   */
  async headObject(key: string): Promise<{ sizeBytes: number } | null> {
    try {
      const head = await this.client.send(
        new HeadObjectCommand({ Bucket: this.bucket, Key: key }),
      );
      return { sizeBytes: head.ContentLength ?? 0 };
    } catch (error) {
      if (error instanceof NotFound) return null;
      throw error;
    }
  }

  /**
   * The first `length` bytes of the object (fewer if it is shorter), fetched as an HTTP range so a
   * large file is never downloaded whole. Docs: GetObjectCommand.d.ts, "To retrieve a byte range of
   * an object" (`Range: "bytes=0-9"` returns 10 bytes; the end of the range is inclusive).
   */
  async readLeadingBytes(key: string, length: number): Promise<Uint8Array> {
    const response = await this.client.send(
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Range: `bytes=0-${length - 1}`,
      }),
    );
    return (await response.Body?.transformToByteArray()) ?? new Uint8Array(0);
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
