import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { ApiClient, type Answer } from '../support/api.ts';
import {
  apply,
  boardOf,
  createCompany,
  createJob,
  createUser,
  question,
  requirement,
  runRecheck,
  saveRequirements,
  submission,
  uploadCv,
  type Job,
  type Person,
} from '../support/data.ts';

const RACES = 10;

/**
 * Prepares ten sets of data, then races on each in turn. The races use `expect.soft`, so a failure
 * shows how many of the ten went wrong.
 */
async function raceTenTimes<T>(prepare: () => Promise<T>, race: (data: T) => Promise<void>): Promise<void> {
  const prepared = await Promise.all(Array.from({ length: RACES }, prepare));
  for (const [index, data] of prepared.entries()) await test.step(`race ${index + 1}`, () => race(data));
}

/** The statuses, lowest first: which of the two calls wins is luck. */
const statusesOf = (answers: Answer[]) => answers.map(({ status }) => status).sort((a, b) => a - b);

const succeeded = ({ status }: Answer) => status < 300;

const CVS = 3;

/** A Job with three CVs that were never checked against its Requirements, and two people who may Re-check it. */
async function jobToRecheck(): Promise<{ job: Job; people: Person[] }> {
  const company = await createCompany({ members: ['recruiter'] });
  const job = await createJob(company, { cvMode: 'required' });
  await Promise.all(Array.from({ length: CVS }, () => apply(job)));
  await saveRequirements(job, [requirement('Knows PostgreSQL', 'postgresql')]);
  return { job, people: [company.owner, company.recruiter] };
}

async function recheckTogether({ job, people }: { job: Job; people: Person[] }): Promise<void> {
  const done = await Promise.all(people.map((person) => runRecheck(job, person)));
  // Both may do the same Application, or one finds it done by the other. Between them they do each one.
  expect.soft(done[0]! + done[1]!, 'every Application was checked').toBeGreaterThanOrEqual(CVS);
  const { api } = job.company.owner;
  expect.soft(await api.ok('GET', `${job.path}/recheck`)).toEqual({ count: 0, paused: false });
  for (const { id } of (await boardOf(job)).cards) {
    const { requirementCheck, embeddingMatch } = await api.ok('GET', `${job.path}/applications/${id}`);
    expect.soft(requirementCheck).toMatchObject({ results: [{ text: 'Knows PostgreSQL', matched: false }] });
    expect.soft(embeddingMatch.state).toEqual({ status: 'scored' });
  }
}

test.describe('two calls at once', { tag: '@races' }, () => {
  test('moving one Application to two Stages moves it once', async () => {
    const company = await createCompany({ members: ['recruiter'] });
    await raceTenTimes(
      async () => {
        const job = await createJob(company);
        return { job, application: await apply(job) };
      },
      async ({ job, application }) => {
        const path = `${job.path}/applications/${application.id}`;
        const [applied, screening, interview] = job.stages;
        const answers = await Promise.all([
          company.owner.api.call('POST', `${path}/move`, { stageId: screening!.id, fromStageId: applied!.id }),
          company.recruiter.api.call('POST', `${path}/move`, { stageId: interview!.id, fromStageId: applied!.id }),
        ]);
        expect.soft(statusesOf(answers)).toEqual([200, 409]);

        const winner = answers.find(({ status }) => status === 200);
        const { stage, events } = await company.owner.api.ok('GET', path);
        expect.soft(stage.id).toBe(winner?.body.stageId);
        const moves = events.filter(({ type }: { type: string }) => type === 'stage_changed');
        expect.soft(moves.map(({ fromStageId, toStageId }: any) => [fromStageId, toStageId])).toEqual([[applied!.id, stage.id]]);
      },
    );
  });

  test('opening the same Job opens it once', async () => {
    const company = await createCompany({ members: ['recruiter'] });
    await raceTenTimes(
      () => createJob(company, { open: false }),
      async (job) => {
        const answers = await Promise.all([
          company.owner.api.call('POST', `${job.path}/open`),
          company.recruiter.api.call('POST', `${job.path}/open`),
        ]);
        expect.soft(statusesOf(answers)).toEqual([200, 409]);
        expect.soft((await company.owner.api.ok('GET', job.path)).status).toBe('open');
      },
    );
  });

  test('closing the same Job closes it once', async () => {
    const company = await createCompany({ members: ['recruiter'] });
    await raceTenTimes(
      () => createJob(company),
      async (job) => {
        const answers = await Promise.all([
          company.owner.api.call('POST', `${job.path}/close`),
          company.recruiter.api.call('POST', `${job.path}/close`),
        ]);
        expect.soft(statusesOf(answers)).toEqual([200, 409]);
        expect.soft((await company.owner.api.ok('GET', job.path)).status).toBe('closed');
      },
    );
  });

  test('publishing the same draft makes one new version', async () => {
    const company = await createCompany({ members: ['recruiter'] });
    await raceTenTimes(
      async () => {
        const job = await createJob(company);
        const fields = [question('short_text', 'City')];
        await company.owner.api.ok('PUT', `${job.path}/form`, { fields, cvMode: 'off' });
        return { job, fields };
      },
      async ({ job, fields }) => {
        const answers = await Promise.all([
          company.owner.api.call('POST', `${job.path}/form/publish`),
          company.recruiter.api.call('POST', `${job.path}/form/publish`),
        ]);
        expect.soft(statusesOf(answers)).toEqual([200, 409]);
        // `createJob` published version 1.
        const form = await company.owner.api.ok('GET', `${job.path}/form`);
        expect.soft(form).toMatchObject({ draft: null, published: { version: 2, fields } });
      },
    );
  });

  test('starting a draft after a publish makes one draft', async () => {
    const company = await createCompany({ members: ['recruiter'] });
    await raceTenTimes(
      () => createJob(company),
      async (job) => {
        const start = (label: string) => ({ fields: [question('short_text', label)], cvMode: 'off' });
        const answers = await Promise.all([
          company.owner.api.call('PUT', `${job.path}/form`, start('City')),
          company.recruiter.api.call('PUT', `${job.path}/form`, start('Country')),
        ]);
        // Both may succeed: the later call then edits the draft that the first one started.
        for (const { status } of answers) expect.soft([200, 409]).toContain(status);
        const saved = answers.filter(succeeded).map(({ body }) => body.fields);
        expect.soft((await company.owner.api.ok('GET', `${job.path}/form`)).draft).toMatchObject({ version: 2 });

        // A second draft would still be there after the first one is published.
        await company.owner.api.ok('POST', `${job.path}/form/publish`);
        const { draft, published } = await company.owner.api.ok('GET', `${job.path}/form`);
        expect.soft(draft).toBeNull();
        expect.soft(published.version).toBe(2);
        expect.soft(saved).toContainEqual(published.fields);
      },
    );
  });

  test('two submits with the same email make one Application', async () => {
    const company = await createCompany();
    await raceTenTimes(
      () => createJob(company),
      async (job) => {
        const [first, second] = [submission(), submission()];
        second.email = first.email;
        const answers = await Promise.all([
          new ApiClient().call('POST', `${job.publicPath}/applications`, first),
          new ApiClient().call('POST', `${job.publicPath}/applications`, second),
        ]);
        expect.soft(statusesOf(answers)).toEqual([201, 409]);
        expect.soft(answers.find(({ status }) => status === 409)?.body.message).toBe("You've already applied for this job.");
        expect.soft((await boardOf(job)).cards.map(({ candidate }) => candidate.email)).toEqual([first.email]);
      },
    );
  });

  test('two submits with the same uploaded file make one Application, which has the file', async () => {
    const company = await createCompany();
    await raceTenTimes(
      async () => {
        const job = await createJob(company, { cvMode: 'required' });
        return { job, cvFileId: await uploadCv(job) };
      },
      async ({ job, cvFileId }) => {
        const bodies = [submission({ cvFileId }), submission({ cvFileId })];
        const answers = await Promise.all(bodies.map((body) => new ApiClient().call('POST', `${job.publicPath}/applications`, body)));
        expect.soft(statusesOf(answers)).toEqual([201, 409]);
        // Refused for the file, not as a second Application of one person.
        expect.soft(answers.find(({ status }) => status === 409)?.body.errors).toEqual([expect.objectContaining({ path: 'cvFileId' })]);

        const { cards } = await boardOf(job);
        expect.soft(cards.map(({ candidate }) => candidate.email)).toEqual([bodies[answers.findIndex(succeeded)]?.email]);
        const { files } = await company.owner.api.ok('GET', `${job.path}/applications/${cards[0].id}`);
        expect.soft(files.map(({ id }: { id: string }) => id)).toEqual([cvFileId]);
      },
    );
  });

  test('adding the same person makes one Member', async () => {
    const company = await createCompany({ members: ['admin'] });
    await raceTenTimes(
      () => createUser(),
      async (person) => {
        const answers = await Promise.all([
          company.owner.api.call('POST', `${company.path}/members`, { email: person.email, role: 'recruiter' }),
          company.admin.api.call('POST', `${company.path}/members`, { email: person.email, role: 'interviewer' }),
        ]);
        expect.soft(statusesOf(answers)).toEqual([201, 409]);

        const members = await company.owner.api.ok('GET', `${company.path}/members`);
        const theirs = members.filter(({ userId }: { userId: string }) => userId === person.id);
        expect.soft(theirs.map(({ role }: { role: string }) => role)).toEqual([answers.find(succeeded)?.body.role]);
      },
    );
  });

  test('saving your own Rating from two screens leaves one of the two', async () => {
    const company = await createCompany({ members: ['interviewer'] });
    const { api, id } = company.interviewer;
    await raceTenTimes(
      async () => {
        const job = await createJob(company);
        return `${job.path}/applications/${(await apply(job)).id}`;
      },
      async (path) => {
        const answers = await Promise.all([
          api.call('PUT', `${path}/rating`, { overall: 2 }),
          api.call('PUT', `${path}/rating`, { overall: 5 }),
        ]);
        // The last save wins, so both succeed.
        expect.soft(statusesOf(answers)).toEqual([200, 200]);
        const { ratings } = await api.ok('GET', path);
        expect.soft(ratings).toHaveLength(1);
        expect.soft(ratings[0]).toMatchObject({ userId: id });
        expect.soft([2, 5]).toContain(ratings[0].overall);
      },
    );
  });

  test('one User creating two Companies gets one', async () => {
    await raceTenTimes(
      () => createUser('Test Owner', { verified: true }),
      async ({ id, api }) => {
        // Two names, so that only the User is the same: a taken address would settle it otherwise.
        const names = ['First', 'Second'].map((name) => `${name} ${id.slice(0, 8)}`);
        const answers = await Promise.all(names.map((name) => api.call('POST', '/companies', { name })));
        expect.soft(statusesOf(answers)).toEqual([201, 409]);
        expect.soft(answers.find(({ status }) => status === 409)?.body.errorCode).toBe('already_owner');

        const companies = await api.ok('GET', '/companies');
        expect.soft(companies.map(({ slug, role }: any) => [slug, role])).toEqual([[answers.find(succeeded)?.body.slug, 'owner']]);
      },
    );
  });

  test('one User joining the Waiting list twice is on it once, with one date', async () => {
    await raceTenTimes(
      () => createUser('Test Owner', { verified: true }),
      async ({ api }) => {
        const onFullBeta = api.onFullBeta();
        const answers = await Promise.all([onFullBeta.call('POST', '/waiting-list'), onFullBeta.call('POST', '/waiting-list')]);
        expect.soft(statusesOf(answers)).toEqual([200, 200]);
        expect.soft(answers[0]).toEqual(answers[1]);
        // The date that stayed, too.
        expect.soft(await onFullBeta.call('POST', '/waiting-list')).toEqual(answers[0]);
      },
    );
  });

  test('two Companies with the same name never share an address or an owner', async () => {
    await raceTenTimes(
      () => Promise.all([createUser('Test Owner', { verified: true }), createUser('Test Owner', { verified: true })]),
      async (people) => {
        const name = `Twins ${people[0].id.slice(0, 8)}`;
        const answers = await Promise.all(people.map(({ api }) => api.call('POST', '/companies', { name })));
        // The loser gets an address of its own, or is asked to try again.
        expect.soft([[201, 201], [201, 409]]).toContainEqual(statusesOf(answers));
        const slugs = answers.filter(succeeded).map(({ body }) => body.slug);
        expect.soft(new Set(slugs).size).toBe(slugs.length);

        for (const [index, { id, api }] of people.entries()) {
          const own = answers[index]!;
          const companies = await api.ok('GET', '/companies');
          expect.soft(companies.map(({ slug }: { slug: string }) => slug)).toEqual(succeeded(own) ? [own.body.slug] : []);
          for (const { slug } of companies) {
            const members = await api.ok('GET', `/companies/${slug}/members`);
            expect.soft(members).toEqual([expect.objectContaining({ userId: id, role: 'owner' })]);
          }
        }
      },
    );
  });

  test('a web address that two Users confirmed goes to one of them, and the other is told', async () => {
    await raceTenTimes(
      () => Promise.all([createUser('Test Owner', { verified: true }), createUser('Test Owner', { verified: true })]),
      async (people) => {
        const slug = `twins-${people[0].id.slice(0, 8)}`;
        const answers = await Promise.all(people.map(({ api }) => api.call('POST', '/companies', { name: 'Twins', slug })));
        expect.soft(statusesOf(answers)).toEqual([201, 409]);
        expect.soft(answers.find(succeeded)?.body.slug).toBe(slug);
        expect.soft(answers.find(({ status }) => status === 409)?.body.errorCode).toBe('address_taken');
      },
    );
  });

  test('a submit during a change of the Requirements is accepted, and a Re-check brings it up to date', async () => {
    const company = await createCompany();
    await raceTenTimes(
      async () => {
        const job = await createJob(company, { cvMode: 'required', requirements: [requirement('Knows PostgreSQL', 'postgresql')] });
        // Scored already, so the change also has vectors to remove from under the submit.
        await apply(job);
        return { job, cvFileId: await uploadCv(job) };
      },
      async ({ job, cvFileId }) => {
        const { api } = company.owner;
        const [saved, submitted] = await Promise.all([
          api.call('PUT', `${job.path}/requirements`, { requirements: [requirement('Knows Terraform', 'terraform')] }),
          new ApiClient().call('POST', `${job.publicPath}/applications`, submission({ cvFileId })),
        ]);
        expect.soft([saved.status, submitted.status]).toEqual([200, 201]);

        const { cards } = await boardOf(job);
        expect.soft(cards).toHaveLength(2);
        // The submit hides an error of its scoring from the Applicant and ends as "not scored", which the
        // Re-check below would repair unseen. In either order it is scored, against the list it saw.
        for (const { id } of cards) {
          const { embeddingMatch } = await api.ok('GET', `${job.path}/applications/${id}`);
          expect.soft(embeddingMatch.state).toEqual({ status: 'scored' });
          expect.soft([1, 2]).toContain(embeddingMatch.version);
        }

        await runRecheck(job);
        expect.soft(await api.ok('GET', `${job.path}/recheck`)).toEqual({ count: 0, paused: false });
        for (const { id } of cards) {
          const { requirementCheck, embeddingMatch } = await api.ok('GET', `${job.path}/applications/${id}`);
          expect.soft(requirementCheck).toMatchObject({ version: 2, results: [{ text: 'Knows Terraform' }] });
          expect.soft(embeddingMatch).toEqual({ version: 2, state: { status: 'scored' } });
        }
        // The stored vectors are not checked: in a very small window a few old ones may stay (free-tier spec).
      },
    );
  });

  test('two Re-checks of one Job both finish and leave every Application up to date', async () => {
    await raceTenTimes(jobToRecheck, recheckTogether);
  });

  test('two sign-ups with the same email make one account', async () => {
    await raceTenTimes(
      async () => `twins-${randomUUID()}@example.test`,
      async (email) => {
        const people = ['First', 'Second'].map((name) => ({ name, email, password: `password-of-${name}` }));
        const answers = await Promise.all(people.map((person) => new ApiClient().call('POST', '/auth/sign-up', person)));
        expect.soft(statusesOf(answers)).toEqual([201, 409]);

        const signIns = await Promise.all(people.map(({ password }) => new ApiClient().call('POST', '/auth/sign-in', { email, password })));
        expect.soft(signIns.map(({ status }) => status)).toEqual(answers.map((answer) => (succeeded(answer) ? 200 : 401)));
      },
    );
  });
});
