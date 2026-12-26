import { describe, expect, it } from 'vitest';
import { readRoutes, routesOf } from './routes.ts';

describe('the route reader', () => {
  it('joins the controller and the method, with and without a path', () => {
    const source = `
/** Answers like @Get('not-a-route'). */
@Public()
@Controller('auth')
export class AuthController {
  @Post('sign-up')
  signUp() {}
}

@Controller('companies/:companySlug/members')
export class MembersController {
  @Get()
  list() {}

  @Delete(':userId')
  remove() {}
}

@Controller()
export class RootController {
  @Patch('settings')
  update() {}
}`;
    expect(routesOf(source, 'a.controller.ts')).toEqual([
      { method: 'POST', path: '/auth/sign-up' },
      { method: 'GET', path: '/companies/:companySlug/members' },
      { method: 'DELETE', path: '/companies/:companySlug/members/:userId' },
      { method: 'PATCH', path: '/settings' },
    ]);
  });

  it.each([
    ['a method path that is not a plain string', `@Controller('jobs')\nclass A {\n  @Get(PATH)\n  a() {}\n}`],
    ['a method path with several values', `@Controller('jobs')\nclass A {\n  @Get(['a', 'b'])\n  a() {}\n}`],
    ['a controller path that is not a plain string', `@Controller({ path: 'jobs' })\nclass A {\n  @Get()\n  a() {}\n}`],
    ['a decorator that answers every method', `@Controller('jobs')\nclass A {\n  @All('a')\n  a() {}\n}`],
  ])('refuses %s instead of skipping it', (_what, source) => {
    expect(() => routesOf(source, 'a.controller.ts')).toThrow(/a\.controller\.ts/);
  });

  it('finds a route decorator behind another one, and none in a comment', () => {
    const source = `@Controller('jobs')\nclass A {\n  // @Get('old')\n  @HttpCode(200) @Post('open')\n  open() {}\n}`;
    expect(routesOf(source, 'a.controller.ts')).toEqual([{ method: 'POST', path: '/jobs/open' }]);
  });

  it('finds the real routes, each once', () => {
    const routes = readRoutes().map(({ method, path }) => `${method} ${path}`);
    expect(routes).toContain('POST /companies/:companySlug/jobs/:jobSlug/applications/:applicationId/move');
    expect(new Set(routes).size).toBe(routes.length);
  });
});
