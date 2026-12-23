import { describe, expect, it } from 'vitest';
import { validateEnv } from './env.schema.js';

// A complete, valid environment, shaped like process.env (every value a string).
const valid = (): Record<string, string> => ({
  PORT: '3001',
  DATABASE_URL: 'postgresql://hiring:hiring@localhost:5432/hiring',
  APP_URL: 'http://localhost:3000',
  INTERNAL_API_SECRET: 'a-long-random-dev-secret',
  S3_BUCKET: 'farraza-dev',
  S3_ENDPOINT: 'http://localhost:9000',
  S3_REGION: 'us-east-1',
  S3_ACCESS_KEY: 'rustfsadmin',
  S3_SECRET_KEY: 'rustfsadmin',
  S3_PUBLIC_BUCKET: 'farraza-dev-public',
  S3_PUBLIC_URL: 'http://localhost:9000/farraza-dev-public',
  GOOGLE_CLIENT_ID: 'dev-client-id',
  GOOGLE_CLIENT_SECRET: 'dev-client-secret',
});

describe('validateEnv', () => {
  it('accepts a valid environment, coercing PORT and keeping unrelated variables', () => {
    const env = validateEnv({
      ...valid(),
      PATH: '/usr/bin',
      NODE_ENV: 'development',
    });

    expect(env.PORT).toBe(3001);
    expect(env.APP_URL).toBe('http://localhost:3000');
    expect(env.PATH).toBe('/usr/bin');
    expect(env.NODE_ENV).toBe('development');
  });

  it('names every missing variable in one error', () => {
    const { DATABASE_URL: _db, S3_BUCKET: _bucket, ...rest } = valid();

    expect(() => validateEnv(rest)).toThrow(/DATABASE_URL[\s\S]*S3_BUCKET/);
  });

  it('lets optional variables be omitted, defaulting the mail sender', () => {
    const env = validateEnv(valid());

    expect(env.S3_FORCE_PATH_STYLE).toBeUndefined();
    expect(env.SMTP_URL).toBeUndefined();
    expect(env.MAIL_FROM).toBe('Farraza <accounts@farraza.app>');
  });

  it('refuses to boot in production without SMTP_URL, naming it', () => {
    expect(() => validateEnv({ ...valid(), NODE_ENV: 'production' })).toThrow(
      /SMTP_URL/,
    );
  });

  it('boots in production when SMTP_URL is set', () => {
    const env = validateEnv({
      ...valid(),
      NODE_ENV: 'production',
      SMTP_URL: 'smtp://user:pass@smtp.example.com:587',
      S3_PUBLIC_URL: 'https://logos.example.com',
    });

    expect(env.SMTP_URL).toBe('smtp://user:pass@smtp.example.com:587');
  });

  describe('queue database', () => {
    it('is optional: unset means the queue uses DATABASE_URL', () => {
      expect(validateEnv(valid()).QUEUE_DATABASE_URL).toBeUndefined();
    });

    it('accepts a direct connection string', () => {
      const url = 'postgresql://user:pass@ep-example.eu-central-1.aws.neon.tech/db';
      expect(validateEnv({ ...valid(), QUEUE_DATABASE_URL: url }).QUEUE_DATABASE_URL).toBe(url);
    });

    it('refuses an empty value', () => {
      expect(() => validateEnv({ ...valid(), QUEUE_DATABASE_URL: '' })).toThrow(/QUEUE_DATABASE_URL/);
    });
  });

  describe('embedding service (Layer 3)', () => {
    it('boots with both variables unset, in production too', () => {
      const env = validateEnv({
        ...valid(),
        NODE_ENV: 'production',
        SMTP_URL: 'smtp://user:pass@smtp.example.com:587',
        S3_PUBLIC_URL: 'https://logos.example.com',
      });

      expect(env.EMBEDDING_BASE_URL).toBeUndefined();
      expect(env.EMBEDDING_MODEL).toBeUndefined();
    });

    it('accepts both together', () => {
      const env = validateEnv({
        ...valid(),
        EMBEDDING_BASE_URL: 'http://localhost:11434',
        EMBEDDING_MODEL: 'qwen3-embedding:0.6b',
      });

      expect(env.EMBEDDING_BASE_URL).toBe('http://localhost:11434');
      expect(env.EMBEDDING_MODEL).toBe('qwen3-embedding:0.6b');
    });

    it('refuses one without the other, naming the missing one', () => {
      expect(() =>
        validateEnv({ ...valid(), EMBEDDING_BASE_URL: 'http://localhost:11434' }),
      ).toThrow(/EMBEDDING_MODEL/);
      expect(() =>
        validateEnv({ ...valid(), EMBEDDING_MODEL: 'qwen3-embedding:0.6b' }),
      ).toThrow(/EMBEDDING_BASE_URL/);
    });

    it('refuses empty or blank values (a "VAR=" line in .env) instead of treating them as unset', () => {
      expect(() =>
        validateEnv({ ...valid(), EMBEDDING_BASE_URL: '', EMBEDDING_MODEL: 'm' }),
      ).toThrow(/EMBEDDING_BASE_URL/);
      expect(() =>
        validateEnv({ ...valid(), EMBEDDING_BASE_URL: 'http://localhost:11434', EMBEDDING_MODEL: '' }),
      ).toThrow(/EMBEDDING_MODEL/);
      expect(() =>
        validateEnv({ ...valid(), EMBEDDING_BASE_URL: 'http://localhost:11434', EMBEDDING_MODEL: '   ' }),
      ).toThrow(/EMBEDDING_MODEL/);
    });

    it('refuses a base URL with another scheme', () => {
      expect(() =>
        validateEnv({
          ...valid(),
          EMBEDDING_BASE_URL: 'ftp://localhost:11434',
          EMBEDDING_MODEL: 'm',
        }),
      ).toThrow(/EMBEDDING_BASE_URL/);
    });

    it('refuses a base URL that is not http(s)', () => {
      expect(() =>
        validateEnv({
          ...valid(),
          EMBEDDING_BASE_URL: 'localhost:11434',
          EMBEDDING_MODEL: 'm',
        }),
      ).toThrow(/EMBEDDING_BASE_URL/);
    });
  });

  describe('public logo bucket', () => {
    it('is required', () => {
      const { S3_PUBLIC_BUCKET: _bucket, S3_PUBLIC_URL: _url, ...rest } = valid();

      expect(() => validateEnv(rest)).toThrow(/S3_PUBLIC_BUCKET[\s\S]*S3_PUBLIC_URL/);
    });

    it('refuses an http address in production, where the logo would be mixed content', () => {
      const production = { ...valid(), NODE_ENV: 'production', SMTP_URL: 'smtp://user:pass@smtp.example.com:587' };

      expect(() => validateEnv(production)).toThrow(/S3_PUBLIC_URL/);
      expect(validateEnv({ ...production, S3_PUBLIC_URL: 'https://logos.example.com' }).S3_PUBLIC_URL).toBe(
        'https://logos.example.com',
      );
    });

    it('refuses a value that is not an http(s) address', () => {
      expect(() => validateEnv({ ...valid(), S3_PUBLIC_URL: 'logos.example.com' })).toThrow(/S3_PUBLIC_URL/);
    });
  });

  it('refuses an S3_FORCE_PATH_STYLE other than "true" or "false"', () => {
    expect(() =>
      validateEnv({ ...valid(), S3_FORCE_PATH_STYLE: 'yes' }),
    ).toThrow(/S3_FORCE_PATH_STYLE/);
  });

  it('names every malformed variable', () => {
    const env = {
      ...valid(),
      APP_URL: 'localhost:3000 no scheme',
      PORT: 'abc',
      INTERNAL_API_SECRET: 'short',
    };

    let message = '';
    try {
      validateEnv(env);
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toMatch(/^Invalid environment variables:/);
    expect(message).toContain('APP_URL');
    expect(message).toContain('PORT');
    expect(message).toContain('INTERNAL_API_SECRET');
  });
});
