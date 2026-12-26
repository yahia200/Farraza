/**
 * A body the API accepts, by route. With a bad one, a 400 could hide that a check on who is calling is
 * missing. A changing route that isn't here takes no body.
 */
import { randomUUID } from 'node:crypto';
import { question, type Job } from './data.ts';
import { nameOf, type Route } from './routes.ts';

const JOB = '/companies/:companySlug/jobs/:jobSlug';
const APPLICATION = `${JOB}/applications/:applicationId`;

const VALID_BODIES: Record<string, (job: Job) => object> = {
  'PATCH /companies/:companySlug/members/:userId': () => ({ role: 'interviewer' }),
  [`PATCH ${JOB}`]: () => ({ title: 'Changed title' }),
  [`PUT ${JOB}/form`]: () => ({ fields: [question('short_text', 'Changed question')], cvMode: 'off' }),
  [`PUT ${JOB}/highlighted-questions`]: (job) => ({ keys: job.questions.slice(0, 1).map(({ key }) => key) }),
  [`PUT ${JOB}/rating-criteria`]: () => ({ keys: ['communication'] }),
  [`PUT ${JOB}/screening-rules`]: () => ({ rules: [] }),
  [`PUT ${JOB}/requirements`]: () => ({
    requirements: [{ id: randomUUID(), text: 'Knows PostgreSQL', tier: 'must_have', keywords: ['postgresql'] }],
  }),
  [`POST ${APPLICATION}/move`]: (job) => ({ stageId: job.stages[1]!.id }),
  [`POST ${APPLICATION}/notes`]: () => ({ body: 'A note' }),
  [`PUT ${APPLICATION}/rating`]: () => ({ overall: 4 }),
};

/** `job` is the one the ids in the body come from. */
export const validBody = (route: Route, job: Job): object | undefined => VALID_BODIES[nameOf(route)]?.(job);
