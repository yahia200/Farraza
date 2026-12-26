import { expect, test } from '@playwright/test';
import { ApiClient, type Answer } from '../support/api.ts';
import { apply, createCompany, createJob, question, submission, uploadCv } from '../support/data.ts';
import { addressOf, nameOf, readRoutes, type Route } from '../support/routes.ts';
import { validBody } from '../support/valid-bodies.ts';

/** Routes that answer without a session. Add one here only on purpose. */
const PUBLIC_ROUTES = [
  'GET /auth/oidc/:provider/callback',
  'GET /auth/oidc/:provider/login',
  'GET /health',
  'GET /public/:companySlug',
  'GET /public/:companySlug/:jobSlug',
  'GET /public/:companySlug/branding',
  'POST /auth/email/verify',
  'POST /auth/password/forgot',
  'POST /auth/password/reset',
  'POST /auth/sign-in',
  'POST /auth/sign-up',
  'POST /public/:companySlug/:jobSlug/applications',
  'POST /public/:companySlug/:jobSlug/uploads',
];
// 'POST /auth/sign-out' is marked public in the code, but it answers 401 too: without a session there
// is nobody to sign out. So it isn't in the list.

/**
 * Company routes with no id after the Company's own, so there is nothing of another Company to put in
 * them. Before adding one, check that it takes no such id in its query or body either.
 */
const NO_ID_TO_SWAP = [
  'GET /companies/:companySlug',
  'GET /companies/:companySlug/jobs',
  'GET /companies/:companySlug/members',
  'GET /companies/:companySlug/overview',
  // Takes an Application id in `?after=`, which has a test of its own below.
  'GET /companies/:companySlug/overview/new-applications',
  'PATCH /companies/:companySlug',
  'POST /companies/:companySlug/jobs',
  // Takes an email address: adding someone from another Company is allowed.
  'POST /companies/:companySlug/members',
  'POST /companies/:companySlug/overview/seen-all',
  'PUT /companies/:companySlug/logo',
];

const routes = readRoutes();
const companyRoutes = routes.filter(({ path }) => path.startsWith('/companies/:companySlug'));
const parametersOf = ({ path }: Route) => [...path.matchAll(/:(\w+)/g)].map(([, name]) => name!);

/** A Company with one of everything that has an id in an address. */
async function companyWithApplication() {
  const company = await createCompany({ members: ['recruiter'] });
  const job = await createJob(company, { questions: [question('short_text', 'City')], cvMode: 'required' });
  const application = await apply(job);
  const ids: Record<string, string> = {
    companySlug: company.slug,
    jobSlug: job.slug,
    applicationId: application.id,
    fileId: application.cvFileId!,
    userId: company.recruiter.id,
    provider: 'google',
  };
  return { company, job, application, ids };
}
type CompanyWithApplication = Awaited<ReturnType<typeof companyWithApplication>>;

/** What the owner gets from every company route that reads. */
async function readEverything({ company, ids }: CompanyWithApplication) {
  const answers: Record<string, Answer> = {};
  for (const route of companyRoutes.filter(({ method }) => method === 'GET')) {
    const { status, body } = await company.owner.api.call('GET', addressOf(route, ids));
    // A link to a file is signed again on every call.
    answers[nameOf(route)] = { status, body: body?.url ? { ...body, url: new URL(body.url).pathname } : body };
  }
  return answers;
}

/** The wrong calls changed nothing, and with the right ids and the right person the addresses do work. */
async function expectUnchanged(company: CompanyWithApplication, before: Awaited<ReturnType<typeof readEverything>>) {
  const after = await readEverything(company);
  expect(after).toEqual(before);
  expect(Object.entries(after).filter(([, { status }]) => status !== 200)).toEqual([]);
}

test.describe("another Company's data", { tag: '@separation' }, () => {
  test('a signed-out visitor gets 401 on every route that is not public', async () => {
    const { job, ids } = await companyWithApplication();
    const answered: string[] = [];
    for (const route of routes) {
      const { status } = await new ApiClient().call(route.method, addressOf(route, ids), validBody(route, job));
      if (status !== 401) answered.push(nameOf(route));
    }
    expect(answered.sort()).toEqual(PUBLIC_ROUTES);
  });

  test('a User outside the Company gets 404 on every one of its routes', async () => {
    const b = await companyWithApplication();
    const { owner: outsider } = await createCompany();
    const before = await readEverything(b);

    const wrong: string[] = [];
    for (const route of companyRoutes) {
      const { status } = await outsider.api.call(route.method, addressOf(route, b.ids), validBody(route, b.job));
      if (status !== 404) wrong.push(`${nameOf(route)}: ${status}`);
    }

    expect(wrong).toEqual([]);
    await expectUnchanged(b, before);
  });

  test("a Member gets 404 for another Company's ids under their own Company's address", async () => {
    const [a, b] = await Promise.all([companyWithApplication(), companyWithApplication()]);
    const before = await readEverything(b);
    const ownBefore = await readEverything(a);

    const wrong: string[] = [];
    const nothingToSwap: string[] = [];
    for (const route of companyRoutes) {
      const [, ...parameters] = parametersOf(route);
      if (parameters.length === 0) nothingToSwap.push(nameOf(route));
      // One id of B at a time among A's own, then all of them.
      const swaps = [...parameters.map((name) => [name]), ...(parameters.length > 1 ? [parameters] : [])];
      for (const swap of swaps) {
        const ids = { ...a.ids, ...Object.fromEntries(swap.map((name) => [name, b.ids[name]!])) };
        const { status } = await a.company.owner.api.call(route.method, addressOf(route, ids), validBody(route, a.job));
        if (status !== 404) wrong.push(`${nameOf(route)} with B's ${swap.join(', ')}: ${status}`);
      }
    }

    expect(wrong).toEqual([]);
    expect(nothingToSwap.sort()).toEqual(NO_ID_TO_SWAP);
    await expectUnchanged(b, before);
    await expectUnchanged(a, ownBefore);
  });

  test("another Company's Application gives an empty page in the New applications list", async () => {
    // A's comes first, so it would be on the page after B's if B's Application were accepted.
    const a = await companyWithApplication();
    const b = await companyWithApplication();
    const list = `${a.company.path}/overview/new-applications`;

    const all = await a.company.owner.api.ok('GET', list);
    expect(all.items).toHaveLength(1);
    const after = await a.company.owner.api.call('GET', `${list}?after=${b.application.id}`);
    expect(after).toEqual({ status: 200, body: { items: [], nextCursor: null } });
  });

  test('a file uploaded for one Job cannot be attached to an Application for another', async () => {
    const [company, other] = await Promise.all([createCompany(), createCompany()]);
    const [job, sameCompany, otherCompany] = await Promise.all([
      createJob(company, { cvMode: 'required' }),
      createJob(company, { cvMode: 'required' }),
      createJob(other, { cvMode: 'required' }),
    ]);
    const cvFileId = await uploadCv(job);

    const message = "Your CV couldn't be attached to this application. Upload it again and resubmit.";
    for (const wrongJob of [sameCompany, otherCompany]) {
      const answer = await new ApiClient().call('POST', `${wrongJob.publicPath}/applications`, submission({ cvFileId }));
      expect(answer).toMatchObject({ status: 409, body: { message, errors: [{ path: 'cvFileId', message }] } });
      const board = await wrongJob.company.owner.api.ok('GET', `${wrongJob.path}/applications`);
      expect(board.columns.flatMap((column: any) => column.applications)).toEqual([]);
    }
    // The file was fine, and still is for its own Job.
    const application = await apply(job, { cvFileId });
    await company.owner.api.ok('GET', `${job.path}/applications/${application.id}/files/${cvFileId}/download`);
  });
});
