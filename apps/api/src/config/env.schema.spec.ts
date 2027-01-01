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
      MAX_COMPANIES: '20',
    });

    expect(env.SMTP_URL).toBe('smtp://user:pass@smtp.example.com:587');
  });

  describe('embedding service (Layer 3)', () => {
    const ollama = {
      EMBEDDING_PROVIDER: 'ollama',
      EMBEDDING_MODEL: 'qwen3-embedding:0.6b',
      EMBEDDING_BASE_URL: 'http://localhost:11434',
    };
    const cloudflare = {
      EMBEDDING_PROVIDER: 'cloudflare',
      EMBEDDING_MODEL: '@cf/qwen/qwen3-embedding-0.6b',
      CLOUDFLARE_ACCOUNT_ID: 'test-account',
      CLOUDFLARE_API_TOKEN: 'test-token',
    };
    /** The variables the boot error names, one per problem line. */
    const refused = (embedding: Record<string, string>): string[] => {
      try {
        validateEnv({ ...valid(), ...embedding });
      } catch (error) {
        return [...(error as Error).message.matchAll(/^  - (\w+): /gm)].map((match) => match[1]!);
      }
      return [];
    };
    const without = (env: Record<string, string>, name: string) =>
      Object.fromEntries(Object.entries(env).filter(([key]) => key !== name));

    it('is off with nothing set, in production too', () => {
      const env = validateEnv({
        ...valid(),
        NODE_ENV: 'production',
        SMTP_URL: 'smtp://user:pass@smtp.example.com:587',
        S3_PUBLIC_URL: 'https://logos.example.com',
        MAX_COMPANIES: '20',
      });

      expect(env.EMBEDDING_PROVIDER).toBeUndefined();
    });

    it.each([
      ['ollama', ollama],
      ['cloudflare', cloudflare],
    ])('starts with the complete set of %s', (_name, set) => {
      expect(validateEnv({ ...valid(), ...set })).toMatchObject(set);
    });

    it.each([
      ['ollama', 'EMBEDDING_MODEL', ollama],
      ['ollama', 'EMBEDDING_BASE_URL', ollama],
      ['cloudflare', 'EMBEDDING_MODEL', cloudflare],
      ['cloudflare', 'CLOUDFLARE_ACCOUNT_ID', cloudflare],
      ['cloudflare', 'CLOUDFLARE_API_TOKEN', cloudflare],
    ])('refuses %s without %s', (_provider, name, set) => {
      expect(refused(without(set, name))).toEqual([name]);
    });

    it('names everything a provider misses at once', () => {
      expect(refused({ EMBEDDING_PROVIDER: 'cloudflare' })).toEqual([
        'EMBEDDING_MODEL',
        'CLOUDFLARE_ACCOUNT_ID',
        'CLOUDFLARE_API_TOKEN',
      ]);
    });

    it.each([
      ['EMBEDDING_BASE_URL', cloudflare, 'http://localhost:11434'],
      ['CLOUDFLARE_ACCOUNT_ID', ollama, 'test-account'],
      ['CLOUDFLARE_API_TOKEN', ollama, 'test-token'],
    ])('refuses %s beside the other provider', (name, set, value) => {
      expect(refused({ ...set, [name]: value })).toEqual([name]);
    });

    it.each([
      ['EMBEDDING_MODEL', 'm'],
      ['EMBEDDING_BASE_URL', 'http://localhost:11434'],
      ['CLOUDFLARE_ACCOUNT_ID', 'test-account'],
      ['CLOUDFLARE_API_TOKEN', 'test-token'],
    ])('refuses %s without a provider, and says to set one', (name, value) => {
      expect(refused({ [name]: value })).toEqual([name]);
      expect(() => validateEnv({ ...valid(), [name]: value })).toThrow(/EMBEDDING_PROVIDER/);
    });

    it('refuses an unknown provider', () => {
      expect(refused({ ...ollama, EMBEDDING_PROVIDER: 'openai' })).toEqual(['EMBEDDING_PROVIDER']);
    });

    it.each([
      ['EMBEDDING_PROVIDER', ollama],
      ['EMBEDDING_MODEL', ollama],
      ['EMBEDDING_BASE_URL', ollama],
      ['CLOUDFLARE_ACCOUNT_ID', cloudflare],
      ['CLOUDFLARE_API_TOKEN', cloudflare],
    ])('refuses an empty or blank %s (a "VAR=" line in .env) instead of treating it as unset', (name, set) => {
      expect(refused({ ...set, [name]: '' })).toEqual([name]);
      expect(refused({ ...set, [name]: '   ' })).toEqual([name]);
    });

    it.each(['ftp://localhost:11434', 'localhost:11434'])('refuses the base URL %s, which is not http(s)', (url) => {
      expect(refused({ ...ollama, EMBEDDING_BASE_URL: url })).toEqual(['EMBEDDING_BASE_URL']);
    });

    it('drops the line break a pasted token ends with, and refuses one inside it without showing it', () => {
      expect(validateEnv({ ...valid(), ...cloudflare, CLOUDFLARE_API_TOKEN: 'test-token\n' }).CLOUDFLARE_API_TOKEN).toBe(
        'test-token',
      );
      const split = { ...cloudflare, CLOUDFLARE_API_TOKEN: 'first-half\nsecond-half' };
      expect(refused(split)).toEqual(['CLOUDFLARE_API_TOKEN']);
      expect(() => validateEnv({ ...valid(), ...split })).not.toThrow(/first-half|second-half/);
    });
  });

  describe('public logo bucket', () => {
    it('is required', () => {
      const { S3_PUBLIC_BUCKET: _bucket, S3_PUBLIC_URL: _url, ...rest } = valid();

      expect(() => validateEnv(rest)).toThrow(/S3_PUBLIC_BUCKET[\s\S]*S3_PUBLIC_URL/);
    });

    it('refuses an http address in production, where the logo would be mixed content', () => {
      const production = {
        ...valid(),
        NODE_ENV: 'production',
        SMTP_URL: 'smtp://user:pass@smtp.example.com:587',
        MAX_COMPANIES: '20',
      };

      expect(() => validateEnv(production)).toThrow(/S3_PUBLIC_URL/);
      expect(validateEnv({ ...production, S3_PUBLIC_URL: 'https://logos.example.com' }).S3_PUBLIC_URL).toBe(
        'https://logos.example.com',
      );
    });

    it('refuses a value that is not an http(s) address', () => {
      expect(() => validateEnv({ ...valid(), S3_PUBLIC_URL: 'logos.example.com' })).toThrow(/S3_PUBLIC_URL/);
    });
  });

  describe('the number of Companies', () => {
    const production = {
      ...valid(),
      NODE_ENV: 'production',
      SMTP_URL: 'smtp://user:pass@smtp.example.com:587',
      S3_PUBLIC_URL: 'https://logos.example.com',
    };

    it('is required in production, where a missing one would mean "no limit"', () => {
      expect(() => validateEnv(production)).toThrow(/^  - MAX_COMPANIES: MAX_COMPANIES is required/m);
      expect(validateEnv({ ...production, MAX_COMPANIES: '20' }).MAX_COMPANIES).toBe(20);
    });

    it('may be left out elsewhere', () => {
      expect(validateEnv({ ...valid(), NODE_ENV: 'development' }).MAX_COMPANIES).toBeUndefined();
    });

    it('may be 0, which closes the Beta to new Companies', () => {
      expect(validateEnv({ ...production, MAX_COMPANIES: '0' }).MAX_COMPANIES).toBe(0);
    });

    // An empty one is a "MAX_COMPANIES=" line in .env: it must not quietly become 0.
    it.each(['', ' ', 'twenty', '-1', '2.5', '1e3', '99999999999999999999'])('refuses "%s"', (value) => {
      expect(() => validateEnv({ ...valid(), MAX_COMPANIES: value })).toThrow(/^  - MAX_COMPANIES: /m);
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
