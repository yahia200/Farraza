/** Every route of the API, read from its controllers, so a new route is tested without anyone adding it to a list. */
import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../../../scripts/local-db.mjs';

export interface Route {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /** Without the `/api` in front, with its parameters: `/companies/:companySlug`. */
  path: string;
}

/** The API had 52 on 26 December 2026. Far fewer means that this reader broke, not that the routes are gone. */
const FEWEST_ROUTES = 50;

const PLAIN_PATH = /^\((?:'([^']*)')?\)/;

/** Throws on a decorator it can't read: a route left out here would never be tested. */
export function routesOf(source: string, file: string): Route[] {
  const pathIn = (decorator: string, rest: string): string => {
    const match = rest.match(PLAIN_PATH);
    if (!match) throw new Error(`${file}: the route reader can't read "@${decorator}${rest.split('\n')[0]}".`);
    return match[1] ?? '';
  };
  const code = source.replace(/\/\*[^]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const [, ...controllers] = code.split('@Controller');
  return controllers.flatMap((controller) => {
    const base = pathIn('Controller', controller);
    return [...controller.matchAll(/@(Get|Post|Put|Patch|Delete|All|Head|Options|Search|Sse)(\(.*)/g)].map(([, name, rest]) => {
      if (!/^(Get|Post|Put|Patch|Delete)$/.test(name!)) throw new Error(`${file}: the route reader doesn't know @${name}.`);
      const path = [base, pathIn(name!, rest!)].filter(Boolean).join('/');
      return { method: name!.toUpperCase() as Route['method'], path: `/${path}` };
    });
  });
}

export function readRoutes(): Route[] {
  const folder = join(ROOT, 'apps/api/src');
  const routes = globSync('**/*.controller.ts', { cwd: folder })
    .sort()
    .flatMap((file) => routesOf(readFileSync(join(folder, file), 'utf8'), file));
  if (routes.length < FEWEST_ROUTES) {
    throw new Error(`Only ${routes.length} routes were found in the API's controllers, fewer than ${FEWEST_ROUTES}: the route reader is broken.`);
  }
  return routes;
}

export const nameOf = ({ method, path }: Route) => `${method} ${path}`;

/** The route's address with these ids in it. Throws for a parameter it has no id for, so a new kind of id can't be missed. */
export function addressOf({ path }: Route, ids: Record<string, string>): string {
  return path.replace(/:(\w+)/g, (_parameter, name: string) => {
    if (!ids[name]) throw new Error(`${path} needs a value for ":${name}".`);
    return ids[name];
  });
}
