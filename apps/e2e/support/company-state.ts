/** What a Member can read of a Company, to compare before and after a call that must change nothing. */
import type { Answer } from './api.ts';
import type { Person } from './data.ts';
import { addressOf, nameOf, readRoutes } from './routes.ts';

export const companyRoutes = readRoutes().filter(({ path }) => path.startsWith('/companies/:companySlug'));

/** What this person gets from every company route that reads, by route. */
export async function readEverything({ api }: Person, ids: Record<string, string>): Promise<Record<string, Answer>> {
  const answers: Record<string, Answer> = {};
  for (const route of companyRoutes.filter(({ method }) => method === 'GET')) {
    const { status, body } = await api.call('GET', addressOf(route, ids));
    // A link to a file is signed again on every call.
    answers[nameOf(route)] = { status, body: body?.url ? { ...body, url: new URL(body.url).pathname } : body };
  }
  return answers;
}
