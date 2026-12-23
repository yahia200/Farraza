import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { RequestMethod, type ExecutionContext } from '@nestjs/common';
import { AuthorizationGuard } from '@nestjs/authorization';
import { describe, expect, it } from 'vitest';

/**
 * The global AuthorizationGuard refuses a handler that declares no check
 * (@Can(), @Can.Anyone() or @Public()). Service specs never pass through it, so
 * this asks the real guard about every route. Policies are faked to allow: the
 * question is only whether each route declares something.
 */
const guard = new AuthorizationGuard(
  { decide: async () => 'allow' } as never,
  { emit: () => undefined } as never,
  {},
);

const routes: [string, Function, Function][] = [];
for (const file of readdirSync(import.meta.dirname, {
  recursive: true,
  encoding: 'utf8',
})) {
  if (!file.endsWith('.controller.ts')) continue;
  const exported: Record<string, unknown> = await import(
    join(import.meta.dirname, file)
  );
  for (const type of Object.values(exported)) {
    if (typeof type !== 'function') continue;
    for (const name of Object.getOwnPropertyNames(type.prototype)) {
      const handler = type.prototype[name] as Function;
      const method: RequestMethod | undefined = Reflect.getMetadata(
        'method',
        handler,
      );
      if (method !== undefined)
        routes.push([`${type.name}.${name}`, type, handler]);
    }
  }
}

describe('route access declarations', () => {
  it('finds the routes', () => {
    expect(routes.length).toBeGreaterThan(30);
  });

  it.each(routes)(
    '%s is not refused for lack of a check',
    async (_name, type, handler) => {
      const context = {
        getClass: () => type,
        getHandler: () => handler,
        getType: () => 'http',
        switchToHttp: () => ({ getRequest: () => ({}) }),
      } as unknown as ExecutionContext;

      await expect(guard.canActivate(context)).resolves.toBe(true);
    },
  );
});
