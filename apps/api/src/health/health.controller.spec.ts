import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../prisma/prisma.service.js';
import { HealthController } from './health.controller.js';

// The Cloud Run startup probe relies on this route failing when the database is unreachable.

function controller(all: () => Promise<unknown[]>) {
  const prisma = { db: { orm: { public: { User: { limit: () => ({ all }) } } } } } as unknown as PrismaService;
  return new HealthController(prisma);
}

describe('GET /api/health', () => {
  it('answers OK when the database responds', async () => {
    const all = vi.fn().mockResolvedValue([]);
    await expect(controller(all).getHealth()).resolves.toBe('OK');
    expect(all).toHaveBeenCalledOnce();
  });

  it('fails when the database is down', async () => {
    const down = () => Promise.reject(new Error('getaddrinfo ENOTFOUND base'));
    await expect(controller(down).getHealth()).rejects.toThrow('ENOTFOUND');
  });
});
