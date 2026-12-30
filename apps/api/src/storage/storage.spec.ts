import type { ConfigService } from '@nestjs/config';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  NoSuchKey,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildObjectKey } from './storage.js';
import { StorageService } from './storage.service.js';

const target = {
  companyId: '0b1a6c7e-1111-4a2b-8c3d-000000000001',
  jobId: '0b1a6c7e-2222-4a2b-8c3d-000000000002',
  fileId: '0b1a6c7e-3333-4a2b-8c3d-000000000003',
};

describe('buildObjectKey', () => {
  it('is made of the company, the job and the file id, nothing the applicant typed', () => {
    expect(buildObjectKey(target)).toBe(
      `companies/${target.companyId}/jobs/${target.jobId}/files/${target.fileId}`,
    );
  });
});

describe('StorageService.createUpload', () => {
  // Signing is a local computation, so no bucket is needed to look at the URL it returns.
  const settings: Record<string, string> = {
    S3_BUCKET: 'test-bucket',
    S3_PUBLIC_BUCKET: 'test-public-bucket',
    S3_ENDPOINT: 'http://localhost:9000',
    S3_REGION: 'us-east-1',
    S3_ACCESS_KEY: 'test-access',
    S3_SECRET_KEY: 'test-secret',
  };
  const config = {
    getOrThrow: (name: string) => settings[name],
    get: (name: string, fallback?: string) => settings[name] ?? fallback,
  } as unknown as ConfigService;
  const storage = new StorageService(config);

  it('returns the key and a URL for exactly that object', async () => {
    const upload = await storage.createUpload(target, {
      contentType: 'application/pdf',
      sizeBytes: 1234,
    });

    expect(upload.key).toBe(buildObjectKey(target));
    expect(new URL(upload.url).pathname).toBe(`/test-bucket/${upload.key}`);
  });

  it('signs the declared content type and length, so the bucket refuses any other', async () => {
    const { url } = await storage.createUpload(target, {
      contentType: 'application/pdf',
      sizeBytes: 1234,
    });

    const signed = new URL(url).searchParams.get('X-Amz-SignedHeaders')?.split(';');
    expect(signed).toEqual(['content-length', 'content-type', 'host']);
  });

  it('adds no checksum the browser could not reproduce', async () => {
    const { url } = await storage.createUpload(target, {
      contentType: 'application/pdf',
      sizeBytes: 1234,
    });

    expect(url.toLowerCase()).not.toContain('checksum');
  });
});

// Reading back what the browser uploaded (verification at submit, ticket 04). The SDK client is the
// boundary: its `send` is replaced, so these check which requests are made and how the answers are
// read, not the network. The same calls were also run against the local RustFS bucket by hand.
describe('StorageService: checking and removing uploaded objects', () => {
  const settings: Record<string, string> = {
    S3_BUCKET: 'test-bucket',
    S3_PUBLIC_BUCKET: 'test-public-bucket',
    S3_ENDPOINT: 'http://localhost:9000',
    S3_REGION: 'us-east-1',
    S3_ACCESS_KEY: 'test-access',
    S3_SECRET_KEY: 'test-secret',
  };
  const config = {
    getOrThrow: (name: string) => settings[name],
    get: (name: string, fallback?: string) => settings[name] ?? fallback,
  } as unknown as ConfigService;
  const storage = new StorageService(config);
  const key = 'companies/c/jobs/j/files/f';

  afterEach(() => {
    vi.restoreAllMocks();
  });

  function stubSend(respond: (command: unknown) => unknown) {
    return vi
      .spyOn(S3Client.prototype, 'send')
      .mockImplementation(
        (async (command: unknown) => respond(command)) as never,
      );
  }

  describe('readLeadingBytes', () => {
    const body = (bytes: number[]) => ({
      transformToByteArray: async () => Uint8Array.from(bytes),
    });

    it('asks for the first bytes as a range, and reports them with the size of the whole object', async () => {
      const send = stubSend(() => ({
        Body: body([0x25, 0x50, 0x44, 0x46]),
        ContentLength: 4,
        ContentRange: 'bytes 0-3/1234',
      }));

      expect(await storage.readLeadingBytes(key, 4)).toEqual({
        bytes: Uint8Array.from([0x25, 0x50, 0x44, 0x46]),
        sizeBytes: 1234,
      });
      expect(send).toHaveBeenCalledTimes(1);
      const command = send.mock.calls[0]![0] as unknown as GetObjectCommand;
      expect(command).toBeInstanceOf(GetObjectCommand);
      expect(command.input).toEqual({
        Bucket: 'test-bucket',
        Key: key,
        Range: 'bytes=0-3',
      });
    });

    // A provider that ignores `Range` answers with the whole object and no Content-Range.
    it('takes the length of the answer as the size when it is not a partial one', async () => {
      stubSend(() => ({ Body: body([1, 2]), ContentLength: 2 }));

      expect(await storage.readLeadingBytes(key, 4)).toEqual({
        bytes: Uint8Array.from([1, 2]),
        sizeBytes: 2,
      });
    });

    it('fails, without guessing a size, when the range does not name one', async () => {
      stubSend(() => ({ Body: body([1]), ContentLength: 1, ContentRange: 'bytes 0-0/*' }));

      await expect(storage.readLeadingBytes(key, 4)).rejects.toThrow('bytes 0-0/*');
    });

    it('reports a missing object as null, not as an error', async () => {
      stubSend(() => {
        throw new NoSuchKey({ message: 'nope', $metadata: { httpStatusCode: 404 } });
      });

      expect(await storage.readLeadingBytes(key, 4)).toBeNull();
    });

    // An object of no bytes has no first byte to give, so the bucket refuses the range.
    it('reports an empty object, whose range cannot be satisfied, as holding nothing', async () => {
      stubSend(() => {
        throw Object.assign(new Error('The requested range is not satisfiable'), {
          name: 'InvalidRange',
        });
      });

      expect(await storage.readLeadingBytes(key, 4)).toEqual({
        bytes: new Uint8Array(0),
        sizeBytes: 0,
      });
    });

    it('hands the limit it was given to the client, which cuts the read off', async () => {
      const limit = new AbortController();
      const send = stubSend(() => ({ Body: body([1]), ContentLength: 1, ContentRange: 'bytes 0-0/1' }));

      await storage.readLeadingBytes(key, 1, limit.signal);

      expect(send.mock.calls[0]![1]).toMatchObject({ abortSignal: limit.signal });
    });

    it('lets any other failure through', async () => {
      stubSend(() => {
        throw new Error('bucket unreachable');
      });

      await expect(storage.readLeadingBytes(key, 4)).rejects.toThrow('bucket unreachable');
    });
  });

  describe('deleteObject', () => {
    it('deletes that object', async () => {
      const send = stubSend(() => ({}));

      await storage.deleteObject(key);

      const command = send.mock.calls[0]![0] as unknown as DeleteObjectCommand;
      expect(command).toBeInstanceOf(DeleteObjectCommand);
      expect(command.input).toEqual({ Bucket: 'test-bucket', Key: key });
    });
  });

  describe('the public bucket', () => {
    it('writes a logo there with its type, cacheable for a year', async () => {
      const send = stubSend(() => ({}));
      const bytes = Uint8Array.from([1, 2, 3]);

      await storage.putPublicObject('company-1/logo', bytes, 'image/png');

      const command = send.mock.calls[0]![0] as unknown as PutObjectCommand;
      expect(command).toBeInstanceOf(PutObjectCommand);
      expect(command.input).toEqual({
        Bucket: 'test-public-bucket',
        Key: 'company-1/logo',
        Body: bytes,
        ContentType: 'image/png',
        CacheControl: 'public, max-age=31536000, immutable',
      });
    });

    it('deletes a logo from there, not from the private bucket', async () => {
      const send = stubSend(() => ({}));

      await storage.deletePublicObject('company-1/logo');

      const command = send.mock.calls[0]![0] as unknown as DeleteObjectCommand;
      expect(command).toBeInstanceOf(DeleteObjectCommand);
      expect(command.input).toEqual({ Bucket: 'test-public-bucket', Key: 'company-1/logo' });
    });
  });
});
