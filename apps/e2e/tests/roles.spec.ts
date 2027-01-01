import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { companyRoutes, readEverything } from '../support/company-state.ts';
import { addMember, apply, createCompany, createJob, createUser, question, type Job, type Person, type Role } from '../support/data.ts';
import { addressOf, nameOf, readRoutes } from '../support/routes.ts';
import { validBody } from '../support/valid-bodies.ts';

type AnyRole = 'owner' | Role;

const MEMBERS: Role[] = ['admin', 'recruiter', 'interviewer'];

const JOB = '/companies/:companySlug/jobs/:jobSlug';
const APPLICATION = `${JOB}/applications/:applicationId`;

/**
 * Who may do what (.scratch/e2e-tests/issues/04-roles.md). Everyone else gets 403. Change it only when
 * the owner decided that a role may do more or less.
 */
const ALLOWED: Record<string, AnyRole[]> = {
  'PATCH /companies/:companySlug': ['owner', 'admin'],
  'PUT /companies/:companySlug/logo': ['owner', 'admin'],
  'POST /companies/:companySlug/jobs': ['owner', 'admin', 'recruiter'],
  [`PATCH ${JOB}`]: ['owner', 'admin', 'recruiter'],
  [`POST ${JOB}/open`]: ['owner', 'admin', 'recruiter'],
  [`POST ${JOB}/close`]: ['owner', 'admin', 'recruiter'],
  [`PUT ${JOB}/form`]: ['owner', 'admin', 'recruiter'],
  [`POST ${JOB}/form/publish`]: ['owner', 'admin', 'recruiter'],
  [`PUT ${JOB}/highlighted-questions`]: ['owner', 'admin', 'recruiter'],
  [`PUT ${JOB}/rating-criteria`]: ['owner', 'admin', 'recruiter'],
  [`PUT ${JOB}/screening-rules`]: ['owner', 'admin', 'recruiter'],
  [`PUT ${JOB}/requirements`]: ['owner', 'admin', 'recruiter'],
  [`POST ${JOB}/recheck`]: ['owner', 'admin', 'recruiter'],
  [`POST ${APPLICATION}/move`]: ['owner', 'admin', 'recruiter'],
  [`POST ${APPLICATION}/notes`]: ['owner', 'admin', 'recruiter', 'interviewer'],
  [`PUT ${APPLICATION}/rating`]: ['owner', 'admin', 'recruiter', 'interviewer'],
  [`POST ${APPLICATION}/seen`]: ['owner', 'admin', 'recruiter', 'interviewer'],
  'POST /companies/:companySlug/overview/seen-all': ['owner', 'admin', 'recruiter', 'interviewer'],
};

/** Here it also matters who the call is about, so they have tests of their own below. */
const MEMBER_ROUTES = [
  'DELETE /companies/:companySlug/members/:userId',
  'PATCH /companies/:companySlug/members/:userId',
  'POST /companies/:companySlug/members',
];

/** What it changes shows only once someone else applies, so it has a test of its own below. */
const FINISH_REVIEW = 'POST /companies/:companySlug/overview/finish-review';

/** Changing routes outside a Company, where nobody has a role. */
const NO_ROLE = [
  'POST /auth/email/verification',
  'POST /auth/email/verify',
  'POST /auth/password/forgot',
  'POST /auth/password/reset',
  'POST /auth/sign-in',
  'POST /auth/sign-out',
  'POST /auth/sign-up',
  'POST /companies',
  'POST /feedback',
  'POST /public/:companySlug/:jobSlug/applications',
  'POST /public/:companySlug/:jobSlug/uploads',
  'POST /waiting-list',
];

/** The roles below each role. A recruiter and an interviewer rank the same. */
const BELOW: Record<AnyRole, Role[]> = {
  owner: ['admin', 'recruiter', 'interviewer'],
  admin: ['recruiter', 'interviewer'],
  recruiter: [],
  interviewer: [],
};

/** What the owner does first, so that the call has something to change. */
const PREPARE: Record<string, (owner: Person, job: Job) => Promise<unknown>> = {
  [`POST ${JOB}/open`]: (owner, job) => owner.api.ok('POST', `${job.path}/close`),
  [`POST ${JOB}/form/publish`]: (owner, job) =>
    owner.api.ok('PUT', `${job.path}/form`, { fields: [...job.questions, question('yes_no', 'Ready to travel')], cvMode: job.cvMode }),
  [`POST ${JOB}/recheck`]: async (owner, job) =>
    owner.api.ok('PUT', `${job.path}/requirements`, await validBody({ method: 'PUT', path: `${JOB}/requirements` }, job)),
};

test.describe('roles', { tag: '@roles' }, () => {
  test('every route that changes something has an expected result for each role', () => {
    const changing = readRoutes().filter(({ method }) => method !== 'GET').map(nameOf);
    expect(changing.sort()).toEqual([...Object.keys(ALLOWED), ...MEMBER_ROUTES, FINISH_REVIEW, ...NO_ROLE].sort());
  });

  for (const [name, allowed] of Object.entries(ALLOWED)) {
    test(`${name}: only ${allowed.join(', ')}`, async () => {
      const route = companyRoutes.find((candidate) => nameOf(candidate) === name)!;
      const company = await createCompany({ members: MEMBERS });
      // The refused roles first, while no allowed call has changed this Company yet.
      for (const role of ['interviewer', 'recruiter', 'admin', 'owner'] as const) {
        await test.step(role, async () => {
          const person = company[role];
          const job = await createJob(company, { questions: [question('short_text', 'City')], cvMode: 'required' });
          const application = await apply(job);
          await PREPARE[name]?.(company.owner, job);
          const ids = { companySlug: company.slug, jobSlug: job.slug, applicationId: application.id, fileId: application.cvFileId!, userId: person.id };
          // The person's own too, because "seen" shows only there.
          const read = async () => ({ owner: await readEverything(company.owner, ids), own: await readEverything(person, ids) });

          const before = await read();
          const answer = await person.api.call(route.method, addressOf(route, ids), await validBody(route, job));
          const after = await read();

          if (allowed.includes(role)) {
            expect(Math.floor(answer.status / 100), `${role} may, and got ${answer.status} ${JSON.stringify(answer.body)}`).toBe(2);
            // Without this, "a refused call changes nothing" could hold because the change can't be seen.
            expect(after, `the call of the ${role} changed nothing`).not.toEqual(before);
          } else {
            expect(answer, `${role} may not`).toMatchObject({ status: 403, body: { message: 'Forbidden' } });
            expect(after, `the refused call of the ${role} changed something`).toEqual(before);
          }
        });
      }
    });
  }

  test(`${FINISH_REVIEW}: every role`, async () => {
    const company = await createCompany({ members: MEMBERS });
    const job = await createJob(company);
    const application = await apply(job);
    for (const role of ['owner', ...MEMBERS] as const) {
      const { api } = company[role];
      const finish = async () => idsOf((await api.ok('POST', `${company.path}/overview/finish-review`, { newestId: application.id })).items);

      expect(await finish(), `someone is still new to the ${role}`).toEqual([application.id]);
      await api.ok('POST', `${job.path}/applications/${application.id}/seen`);
      expect(await finish(), `nobody is new to the ${role}`).toEqual([]);
    }

    const next = await apply(job);
    for (const role of ['owner', ...MEMBERS] as const) {
      const { newApplications } = await company[role].api.ok('GET', `${company.path}/overview`);
      expect(idsOf(newApplications.items), `new to the ${role} after their review`).toEqual([next.id]);
    }
  });

  for (const role of ['owner', ...MEMBERS] as const) {
    test(`Members: the ${role} may add, change and remove ${BELOW[role].join(', ') || 'nobody'}`, async () => {
      const company = await createCompany({ members: MEMBERS });
      const caller = company[role];
      const colleagues = await Promise.all(MEMBERS.map(async (theirs) => ({ person: await addMember(company, theirs), role: theirs as AnyRole })));
      const others = [...colleagues, { person: company.owner, role: 'owner' as const }];
      const below = (theirs: AnyRole) => (BELOW[role] as AnyRole[]).includes(theirs);
      const members = `${company.path}/members`;
      const roles = async () => rolesOf(await company.owner.api.ok('GET', members));

      for (const given of MEMBERS) {
        const { id, email } = await createUser();
        const before = await roles();
        const answer = await caller.api.call('POST', members, { email, role: given });
        expect(answer.status, `adds someone as ${given}`).toBe(below(given) ? 201 : 403);
        expect(await roles(), `adds someone as ${given}`).toEqual(below(given) ? { ...before, [id]: given } : before);
      }

      for (const { person, role: current } of [...others, { person: caller, role }]) {
        for (const next of MEMBERS.filter((other) => other !== current)) {
          const what = `changes ${person === caller ? 'their own role' : `the ${current}`} to ${next}`;
          const may = below(current) && below(next);
          const before = await roles();
          const answer = await caller.api.call('PATCH', `${members}/${person.id}`, { role: next });
          expect(answer.status, what).toBe(may ? 200 : 403);
          expect(await roles(), what).toEqual(may ? { ...before, [person.id]: next } : before);
          if (may) await company.owner.api.ok('PATCH', `${members}/${person.id}`, { role: current });
        }
      }

      // Nobody gives the owner's role: the body is refused before the role of the caller is looked at.
      const before = await roles();
      const { email } = await createUser();
      expect((await caller.api.call('POST', members, { email, role: 'owner' })).status).toBe(400);
      expect((await caller.api.call('PATCH', `${members}/${colleagues[0]!.person.id}`, { role: 'owner' })).status).toBe(400);
      expect(await roles()).toEqual(before);

      for (const { person, role: theirs } of others) {
        const { [person.id]: _removed, ...rest } = await roles();
        const answer = await caller.api.call('DELETE', `${members}/${person.id}`);
        expect(answer.status, `removes the ${theirs}`).toBe(below(theirs) ? 204 : 403);
        // Asked by the person first: their very next call has to be refused.
        expect((await person.api.call('GET', company.path)).status, `the ${theirs} after that`).toBe(below(theirs) ? 404 : 200);
        expect(await roles(), `removes the ${theirs}`).toEqual(below(theirs) ? rest : { ...rest, [person.id]: theirs });
      }
    });
  }

  test('Members: anyone may leave, except the owner', async () => {
    const company = await createCompany({ members: MEMBERS });
    for (const role of MEMBERS) {
      const { id, api } = company[role];
      expect((await api.call('DELETE', `${company.path}/members/${id}`)).status, `the ${role} leaves`).toBe(204);
      expect((await api.call('GET', company.path)).status, `the ${role} after leaving`).toBe(404);
    }
    const { id, api } = company.owner;
    expect((await api.call('DELETE', `${company.path}/members/${id}`)).status).toBe(403);
    expect(rolesOf(await api.ok('GET', `${company.path}/members`))).toEqual({ [id]: 'owner' });
  });

  test('Members: an email without an account answers 404, and a Member added again 409', async () => {
    const company = await createCompany({ members: ['recruiter'] });
    const { owner, recruiter } = company;
    const members = `${company.path}/members`;
    const before = await owner.api.ok('GET', members);

    const unknown = await owner.api.call('POST', members, { email: `nobody-${recruiter.email}`, role: 'interviewer' });
    expect(unknown).toMatchObject({ status: 404, body: { message: 'No account uses that email. Ask them to sign up first.' } });
    // With another role, which must not replace the one they have.
    const again = await owner.api.call('POST', members, { email: recruiter.email, role: 'admin' });
    expect(again).toMatchObject({ status: 409, body: { message: 'That person is already a member.' } });
    expect(await owner.api.ok('GET', members)).toEqual(before);
  });

  test('an interviewer reads no drafts, no choices for Highlighted questions and no auto-rejected Applications', async () => {
    const company = await createCompany({ members: MEMBERS });
    const permit = question('yes_no', 'Work permit', { required: true });
    const [job, draft] = await Promise.all([createJob(company, { questions: [permit] }), createJob(company, { open: false })]);
    await company.owner.api.ok('PUT', `${job.path}/screening-rules`, {
      rules: [{ id: randomUUID(), questionKey: permit.key, outcome: 'reject', condition: { type: 'yes_no', answer: true } }],
    });
    const rejected = await apply(job, { answers: { [permit.key]: false } });
    const passed = await apply(job, { answers: { [permit.key]: true } });

    const readBy = async ({ api }: Person) => {
      const overview = await api.ok('GET', `${company.path}/overview`);
      const { items } = await api.ok('GET', `${company.path}/overview/new-applications`);
      const { highlightQuestionChoices } = await api.ok('GET', `${job.path}/applications`);
      return {
        drafts: overview.unfinishedDrafts,
        choices: highlightQuestionChoices?.map(({ key }: { key: string }) => key) ?? null,
        shownAsNew: { ids: idsOf(overview.newApplications.items), total: overview.newApplications.total },
        allNew: idsOf(items),
      };
    };

    for (const role of ['owner', 'admin', 'recruiter'] as const) {
      expect(await readBy(company[role]), role).toEqual({
        drafts: { items: [{ title: draft.title, slug: draft.slug }], total: 1 },
        choices: [permit.key],
        shownAsNew: { ids: [passed.id, rejected.id], total: 2 },
        allNew: [passed.id, rejected.id],
      });
    }
    expect(await readBy(company.interviewer)).toEqual({
      drafts: undefined,
      choices: null,
      shownAsNew: { ids: [passed.id], total: 1 },
      allNew: [passed.id],
    });
  });
});

const rolesOf = (members: { userId: string; role: AnyRole }[]) => Object.fromEntries(members.map(({ userId, role }) => [userId, role]));
const idsOf = (rows: { id: string }[]) => rows.map(({ id }) => id);
