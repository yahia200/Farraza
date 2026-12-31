/**
 * Data for a test, made through the API. A test says only what matters to it:
 *
 *   const acme = await createCompany({ members: ['recruiter'] });
 *   const city = question('short_text', 'City');
 *   const job = await createJob(acme, { questions: [city] });
 *   const application = await apply(job, { answers: { [city.key]: 'Cairo' } });
 *   await acme.recruiter.api.call('POST', `${job.path}/applications/${application.id}/seen`);
 *
 * Every name is random, so nothing is shared between tests and nothing has to be cleaned up.
 */
import { randomInt, randomUUID } from 'node:crypto';
import { ApiClient } from './api.ts';
import { linkIn, waitForEmail } from './mail.ts';

export type Role = 'admin' | 'recruiter' | 'interviewer';

export interface Person {
  id: string;
  name: string;
  email: string;
  password: string;
  /** Signed in as this person, from their own visitor address. */
  api: ApiClient;
}

export interface Company {
  id: string;
  name: string;
  slug: string;
  /** Where its API routes start: `/companies/acme`. */
  path: string;
  owner: Person;
}

export interface Question {
  key: string;
  type: string;
  label: string;
  helpText: string | null;
  required: boolean;
  config: object;
}

export interface Requirement {
  id: string;
  text: string;
  tier: 'must_have' | 'nice_to_have';
  keywords: string[];
}

export type CvMode = 'off' | 'optional' | 'required';

export interface Stage {
  id: string;
  name: string;
  position: number;
  kind: string;
}

export interface Job {
  id: string;
  title: string;
  slug: string;
  /** Where its API routes start: `/companies/acme/jobs/engineer`. */
  path: string;
  /** Where Applicants find it, in the API and, without `/public`, in the web app. */
  publicPath: string;
  stages: Stage[];
  questions: Question[];
  cvMode: CvMode;
  company: Company;
}

export interface Application {
  id: string;
  name: string;
  email: string;
  phone: string;
  /** Null when it was sent without a CV. */
  cvFileId: string | null;
}

const unique = () => randomUUID().slice(0, 8);

/** A User with no Company, signed in. Their email address isn't verified unless the test asks for it. */
export async function createUser(name = 'Test User', { verified = false }: { verified?: boolean } = {}): Promise<Person> {
  const api = new ApiClient();
  const account = { name, email: `user-${randomUUID()}@example.test`, password: 'e2e-only-password' };
  const { id } = await api.ok('POST', '/auth/sign-up', account);
  const person = { id, ...account, api };
  if (verified) await verifyEmail(person);
  return person;
}

/**
 * Uses the link that sign-up sent, as the web app's verify page does. Asking for another one instead
 * would count towards the limit of 5 per visitor.
 */
async function verifyEmail({ email, api }: Person): Promise<void> {
  const link = linkIn(await waitForEmail(email, 'Confirm your email address'));
  await api.ok('POST', '/auth/email/verify', { token: new URL(link).searchParams.get('token') });
}

/** A Company with an owner, whose email is verified, and one Member of each role named, under that name: `company.recruiter`. */
export async function createCompany<R extends Role = never>({ members = [] }: { members?: R[] } = {}): Promise<Company & Record<R, Person>> {
  const owner = await createUser('Test Owner', { verified: true });
  const { id, name, slug } = await owner.api.ok('POST', '/companies', { name: `Company ${unique()}` });
  const company: Company = { id, name, slug, path: `/companies/${slug}`, owner };
  const added = await Promise.all(members.map(async (role) => [role, await addMember(company, role)] as const));
  return { ...company, ...(Object.fromEntries(added) as Record<R, Person>) };
}

/** A new User who joins the Company now, so what was submitted before is not New to them. */
export async function addMember(company: Company, role: Role): Promise<Person> {
  const person = await createUser(`Test ${role}`);
  await company.owner.api.ok('POST', `${company.path}/members`, { email: person.email, role });
  return person;
}

const DEFAULT_CONFIG: Record<string, object> = {
  short_text: { maxLength: 200 },
  long_text: { maxLength: 2000 },
  yes_no: {},
  number: { min: null, max: null, integerOnly: false },
  date: { min: null, max: null },
  url: {},
};

/** The other types need a `config` (packages/shared/src/form-fields.ts). */
export function question(type: string, label: string, { required = false, config = DEFAULT_CONFIG[type] }: { required?: boolean; config?: object } = {}): Question {
  if (!config) throw new Error(`A ${type} question needs a config.`);
  return { key: randomUUID(), type, label, helpText: null, required, config };
}

/** A must-have, unless the test asks otherwise, that a CV meets when it holds the keyword. */
export function requirement(text: string, keyword: string, { tier = 'must_have' }: { tier?: Requirement['tier'] } = {}): Requirement {
  return { id: randomUUID(), text, tier, keywords: [keyword] };
}

/** Replaces the Job's Requirements. Applications already there are behind until a Re-check. */
export async function saveRequirements(job: Pick<Job, 'path' | 'company'>, requirements: Requirement[]): Promise<void> {
  await job.company.owner.api.ok('PUT', `${job.path}/requirements`, { requirements });
}

/** Sends one batch of a Re-check after the other, as the open Settings tab does. Returns how many Applications it did. */
export async function runRecheck(job: Job, person: Person = job.company.owner): Promise<number> {
  let processed = 0;
  let next = { after: null, version: null };
  for (;;) {
    const { done, after, version, ...answer } = await person.api.ok('POST', `${job.path}/recheck`, next);
    processed += answer.processed;
    if (done) return processed;
    next = { after, version };
  }
}

/** A Job with a published form. It is open unless the test asks otherwise. */
export async function createJob(
  company: Company,
  {
    questions = [],
    cvMode = 'off',
    requirements = [],
    open = true,
  }: { questions?: Question[]; cvMode?: CvMode; requirements?: Requirement[]; open?: boolean } = {},
): Promise<Job> {
  const { api } = company.owner;
  const { id, title, slug, stages } = await api.ok('POST', `${company.path}/jobs`, { title: `Engineer ${unique()}` });
  const path = `${company.path}/jobs/${slug}`;
  await api.ok('PUT', `${path}/form`, { fields: questions, cvMode });
  await api.ok('POST', `${path}/form/publish`);
  if (requirements.length) await saveRequirements({ path, company }, requirements);
  if (open) await api.ok('POST', `${path}/open`);
  return { id, title, slug, path, publicPath: `/public/${company.slug}/${slug}`, stages, questions, cvMode, company };
}

/** Uploads a small CV for this Job. It belongs to no Application until a submit names it. */
export async function uploadCv(job: Job): Promise<string> {
  // The API looks at the first bytes only: https://github.com/sindresorhus/file-type
  const bytes = Buffer.from('%PDF-1.4\n% Not a readable PDF, made by the E2E suite.\n');
  const file = { purpose: 'cv', originalName: 'cv.pdf', contentType: 'application/pdf', sizeBytes: bytes.length };
  const { fileId, url, contentType } = await new ApiClient().ok('POST', `${job.publicPath}/uploads`, file);
  const upload = await fetch(url, { method: 'PUT', headers: { 'content-type': contentType }, body: bytes });
  if (!upload.ok) throw new Error(`The CV upload answered ${upload.status}: ${await upload.text()}`);
  return fileId;
}

const CV_TEXT = 'Software engineer with eight years of experience in building and running web applications for small companies in Cairo.';

export interface ApplicationInput {
  name?: string;
  email?: string;
  phone?: string;
  /** By question key. */
  answers?: Record<string, unknown>;
  /** A file from `uploadCv`. Without it, a Job that takes a CV gets a new one. */
  cvFileId?: string;
  /** What the browser would have read from the CV. Under 100 characters, the API marks the CV as unreadable. */
  cvText?: string;
}

/** The body of a submit, for a test that sends it itself and looks at the answer. */
export function submission({ cvFileId, cvText = CV_TEXT, ...rest }: ApplicationInput = {}) {
  return {
    name: 'Test Applicant',
    email: `applicant-${randomUUID()}@example.test`,
    phone: `+2010${randomInt(10_000_000, 100_000_000)}`,
    answers: {},
    ...rest,
    ...(cvFileId && { cvFileId, cvText: { text: cvText, status: 'readable' } }),
  };
}

/** The Job's board as this person gets it. `cards` are the Applications of all its Stages, in their order. */
export async function boardOf(job: Job, person: Person = job.company.owner): Promise<{ columns: any[]; cards: any[]; [more: string]: any }> {
  const board = await person.api.ok('GET', `${job.path}/applications`);
  return { ...board, cards: board.columns.flatMap(({ applications }: any) => applications) };
}

/** Applies as a new visitor. The Application's id is read from the board, because a submit doesn't return it. */
export async function apply(job: Job, input: ApplicationInput = {}): Promise<Application> {
  const cvFileId = input.cvFileId ?? (job.cvMode === 'off' ? undefined : await uploadCv(job));
  const body = submission({ ...input, cvFileId });
  await new ApiClient().ok('POST', `${job.publicPath}/applications`, body);
  const card = (await boardOf(job)).cards.find(({ candidate }) => candidate.email === body.email.toLowerCase());
  if (!card) throw new Error(`The Application of ${body.email} is not on the board of ${job.path}.`);
  return { id: card.id, name: body.name, email: body.email, phone: body.phone, cvFileId: cvFileId ?? null };
}

/** Applies in this order, one after the other, so the last name is the newest. */
export async function applyInOrder(job: Job, names: string[]): Promise<Application[]> {
  const applications: Application[] = [];
  for (const name of names) applications.push(await apply(job, { name }));
  return applications;
}
