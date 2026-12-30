/**
 * A body the API accepts, by company route. With a bad one, a 400 could hide that a check on who is
 * calling is missing. A company route that changes something and isn't here takes no body.
 */
import { randomUUID } from 'node:crypto';
import { LOGO_URL } from '../setup/settings.ts';
import { boardOf, createUser, question, requirement, type Job } from './data.ts';
import { logoForm } from './logo.ts';
import { nameOf, type Route } from './routes.ts';

const JOB = '/companies/:companySlug/jobs/:jobSlug';
const APPLICATION = `${JOB}/applications/:applicationId`;

const VALID_BODIES: Record<string, (job: Job) => object | Promise<object>> = {
  'PATCH /companies/:companySlug': () => ({
    name: `Changed ${randomUUID().slice(0, 8)}`,
    brandColor: '#1a73e8',
    logoUrl: `${LOGO_URL}/changed.png`,
  }),
  'PUT /companies/:companySlug/logo': logoForm,
  // Someone with an account who is no Member yet: for an unknown email the answer is 404, as for an outsider.
  'POST /companies/:companySlug/members': async () => ({ email: (await createUser()).email, role: 'interviewer' }),
  'POST /companies/:companySlug/overview/finish-review': async (job) => ({ newestId: (await boardOf(job)).cards[0].id }),
  'POST /companies/:companySlug/jobs': () => ({ title: `Added ${randomUUID().slice(0, 8)}` }),
  'PATCH /companies/:companySlug/members/:userId': () => ({ role: 'interviewer' }),
  [`PATCH ${JOB}`]: () => ({ title: 'Changed title' }),
  [`PUT ${JOB}/form`]: () => ({ fields: [question('short_text', 'Changed question')], cvMode: 'off' }),
  [`PUT ${JOB}/highlighted-questions`]: (job) => ({ keys: job.questions.slice(0, 1).map(({ key }) => key) }),
  [`PUT ${JOB}/rating-criteria`]: () => ({ keys: ['communication'] }),
  [`PUT ${JOB}/screening-rules`]: (job) => ({
    rules: job.questions
      .filter(({ type }) => type === 'short_text')
      .slice(0, 1)
      .map(({ key }) => ({
        id: randomUUID(),
        questionKey: key,
        outcome: 'flag',
        condition: { type: 'short_text', op: 'any_of', words: ['Cairo'] },
      })),
  }),
  [`PUT ${JOB}/requirements`]: () => ({ requirements: [requirement('Knows PostgreSQL', 'postgresql')] }),
  [`POST ${JOB}/recheck`]: () => ({ after: null, version: null }),
  [`POST ${APPLICATION}/move`]: (job) => ({ stageId: job.stages[1]!.id }),
  [`POST ${APPLICATION}/notes`]: () => ({ body: 'A note' }),
  [`PUT ${APPLICATION}/rating`]: () => ({ overall: 4 }),
};

/** `job` is the one the ids in the body come from. */
export const validBody = async (route: Route, job: Job): Promise<object | undefined> => VALID_BODIES[nameOf(route)]?.(job);
