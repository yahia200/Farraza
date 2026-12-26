import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { makeJobOlder } from '../support/ageing.ts';
import { ApiClient } from '../support/api.ts';
import { addMember, apply, createCompany, createJob, question, submission, type Application, type Company, type Job, type Person } from '../support/data.ts';

const overviewOf = (person: Person, company: Company) => person.api.ok('GET', `${company.path}/overview`);

const namesIn = (items: { candidate: { name: string } }[]) => items.map(({ candidate }) => candidate.name);

/** What a Member sees under New applications: the names, newest first, and the total. */
async function newTo(person: Person, company: Company) {
  const { items, total } = (await overviewOf(person, company)).newApplications;
  return { names: namesIn(items), total };
}

/** "Show all", page by page until there is no cursor. */
async function allNewTo(person: Person, company: Company): Promise<any[][]> {
  const pages: any[][] = [];
  let after = '';
  do {
    const { items, nextCursor } = await person.api.ok('GET', `${company.path}/overview/new-applications${after && `?after=${after}`}`);
    pages.push(items);
    after = nextCursor;
  } while (after && pages.length < 10);
  return pages;
}

const stage = (job: Job, name: string) => job.stages.find((each) => each.name === name)!;

const move = (person: Person, job: Job, application: Application, to: string) =>
  person.api.ok('POST', `${job.path}/applications/${application.id}/move`, { stageId: stage(job, to).id });

const rate = (person: Person, job: Job, application: Application, overall: number) =>
  person.api.ok('PUT', `${job.path}/applications/${application.id}/rating`, { overall });

/** Applies in this order, one after the other, so the last name is the newest. */
async function applyInOrder(job: Job, names: string[]): Promise<Application[]> {
  const applications: Application[] = [];
  for (const name of names) applications.push(await apply(job, { name }));
  return applications;
}

test.describe('the lists and counts', { tag: '@lists' }, () => {
  test('New applications shows the five newest and counts them all', async () => {
    const company = await createCompany({ members: ['interviewer'] });
    const [first, second] = [await createJob(company), await createJob(company)];
    await applyInOrder(first, ['One', 'Two', 'Three']);
    await applyInOrder(second, ['Four', 'Five', 'Six']);
    await applyInOrder(first, ['Seven']);

    for (const person of [company.owner, company.interviewer]) {
      const { newApplications } = await overviewOf(person, company);
      expect(newApplications.total).toBe(7);
      expect(newApplications.items.map((item: any) => [item.candidate.name, item.job.slug, item.marker])).toEqual([
        ['Seven', first.slug, null],
        ['Six', second.slug, null],
        ['Five', second.slug, null],
        ['Four', second.slug, null],
        ['Three', first.slug, null],
      ]);
      const pages = await allNewTo(person, company);
      expect(pages.map(namesIn)).toEqual([['Seven', 'Six', 'Five', 'Four', 'Three', 'Two', 'One']]);
    }
  });

  test('an Application stays New until this Member marks it as seen', async () => {
    const company = await createCompany({ members: ['interviewer'] });
    const { owner, interviewer } = company;
    const job = await createJob(company);
    const [, two] = await applyInOrder(job, ['One', 'Two', 'Three']);
    const everything = { names: ['Three', 'Two', 'One'], total: 3 };

    // Reading it marks nothing: the web app sends `seen` itself once the page is on screen.
    await owner.api.ok('GET', `${job.path}/applications/${two!.id}`);
    expect(await newTo(owner, company)).toEqual(everything);

    await owner.api.ok('POST', `${job.path}/applications/${two!.id}/seen`);
    expect(await newTo(owner, company)).toEqual({ names: ['Three', 'One'], total: 2 });
    expect(await newTo(interviewer, company)).toEqual(everything);

    await interviewer.api.ok('POST', `${company.path}/overview/seen-all`);
    expect(await newTo(interviewer, company)).toEqual({ names: [], total: 0 });
    expect(await allNewTo(interviewer, company)).toEqual([[]]);
    expect(await newTo(owner, company)).toEqual({ names: ['Three', 'One'], total: 2 });
  });

  test('a later Member sees only what was submitted after they joined', async () => {
    const company = await createCompany();
    const job = await createJob(company);
    await applyInOrder(job, ['Before']);
    const recruiter = await addMember(company, 'recruiter');
    const interviewer = await addMember(company, 'interviewer');
    expect(await newTo(recruiter, company)).toEqual({ names: [], total: 0 });
    await applyInOrder(job, ['After']);

    expect(await newTo(recruiter, company)).toEqual({ names: ['After'], total: 1 });
    expect(await newTo(interviewer, company)).toEqual({ names: ['After'], total: 1 });
    expect(await newTo(company.owner, company)).toEqual({ names: ['After', 'Before'], total: 2 });
  });

  test('an auto-rejected Application is New until it is rejected by hand, but not to an interviewer', async () => {
    const company = await createCompany({ members: ['admin', 'recruiter', 'interviewer'] });
    const { owner, admin, recruiter, interviewer } = company;
    const permit = question('yes_no', 'Work permit');
    const job = await createJob(company, { questions: [permit] });
    const rule = { id: randomUUID(), questionKey: permit.key, outcome: 'reject', condition: { type: 'yes_no', answer: true } };
    await owner.api.ok('PUT', `${job.path}/screening-rules`, { rules: [rule] });
    // Five others, so the overview's list is full and its total comes from the count.
    await applyInOrder(job, ['One', 'Two', 'Three', 'Four', 'Five']);
    const rejected = await apply(job, { name: 'No permit', answers: { [permit.key]: false } });

    const others = ['Five', 'Four', 'Three', 'Two', 'One'];
    const managers = [owner, admin, recruiter];
    const expectListedWith = async (person: Person, marker: object | null) => {
      const { newApplications } = await overviewOf(person, company);
      const [pageOfAll] = await allNewTo(person, company);
      expect(newApplications.total).toBe(6);
      expect(namesIn(newApplications.items)).toEqual(['No permit', ...others.slice(0, 4)]);
      expect(namesIn(pageOfAll!)).toEqual(['No permit', ...others]);
      for (const [first, ...rest] of [newApplications.items, pageOfAll!]) {
        expect(first.marker).toEqual(marker);
        expect(rest.filter((item: any) => item.marker)).toEqual([]);
      }
    };
    const expectNotListed = async (person: Person) => {
      expect(await newTo(person, company)).toEqual({ names: others, total: 5 });
      expect((await allNewTo(person, company)).map(namesIn)).toEqual([others]);
    };

    for (const person of managers) {
      await expectListedWith(person, { type: 'rejected', reasons: ['Work permit was No, expected Yes'] });
    }
    await expectNotListed(interviewer);

    await move(recruiter, job, rejected, 'Applied');
    for (const person of [...managers, interviewer]) await expectListedWith(person, null);

    await move(recruiter, job, rejected, 'Rejected');
    for (const person of [...managers, interviewer]) await expectNotListed(person);
  });

  test('"Show all" gives every New application once, over as many pages as it takes', async () => {
    const company = await createCompany({ members: ['interviewer'] });
    const job = await createJob(company);
    const submit = (name: string) => new ApiClient().ok('POST', `${job.publicPath}/applications`, submission({ name }));
    const names = Array.from({ length: 50 }, (_, index) => `Applicant ${index + 1}`);
    for (const name of names) await submit(name);
    const newestFirst = names.toReversed();

    for (const person of [company.owner, company.interviewer]) {
      // Two full pages: the second must know that nothing follows.
      expect((await allNewTo(person, company)).map(namesIn)).toEqual([newestFirst.slice(0, 25), newestFirst.slice(25)]);
      expect((await newTo(person, company)).total).toBe(50);
    }

    await submit('One more');
    const pages = await allNewTo(company.owner, company);
    expect(pages.map(({ length }) => length)).toEqual([25, 25, 1]);
    expect(namesIn(pages.flat())).toEqual(['One more', ...newestFirst]);
  });

  test('Applications of a closed Job leave New applications and come back when it reopens', async () => {
    const company = await createCompany({ members: ['interviewer'] });
    const [closing, open] = [await createJob(company), await createJob(company)];
    await applyInOrder(closing, ['One']);
    await applyInOrder(open, ['Two']);
    await applyInOrder(closing, ['Three']);
    const people = [company.owner, company.interviewer];

    await company.owner.api.ok('POST', `${closing.path}/close`);
    for (const person of people) {
      expect(await newTo(person, company)).toEqual({ names: ['Two'], total: 1 });
      expect((await allNewTo(person, company)).map(namesIn)).toEqual([['Two']]);
    }

    await company.owner.api.ok('POST', `${closing.path}/open`);
    for (const person of people) {
      expect(await newTo(person, company)).toEqual({ names: ['Three', 'Two', 'One'], total: 3 });
      expect((await allNewTo(person, company)).map(namesIn)).toEqual([['Three', 'Two', 'One']]);
    }
  });

  test('Waiting for your rating lists what is in the Interview Stage until this interviewer rates it', async () => {
    const company = await createCompany({ members: ['recruiter', 'interviewer'] });
    const { owner, recruiter, interviewer } = company;
    const job = await createJob(company);
    const [one, two, three] = await applyInOrder(job, ['One', 'Two', 'Three', 'Still in Applied']);
    // Not in the order they applied in: the list goes by when they applied.
    await move(recruiter, job, two!, 'Interview');
    await move(recruiter, job, one!, 'Interview');
    await move(recruiter, job, three!, 'Screening');
    const waiting = async () => {
      const { items, total } = (await overviewOf(interviewer, company)).waitingForRating;
      return { names: namesIn(items), total };
    };

    // Each Application shows once on the overview, and these are still under New applications.
    expect(await waiting()).toEqual({ names: [], total: 0 });
    await interviewer.api.ok('POST', `${company.path}/overview/seen-all`);
    expect(await waiting()).toEqual({ names: ['One', 'Two'], total: 2 });
    for (const person of [owner, recruiter]) expect(await overviewOf(person, company)).not.toHaveProperty('waitingForRating');

    await rate(recruiter, job, one!, 5);
    expect(await waiting()).toEqual({ names: ['One', 'Two'], total: 2 });
    await rate(interviewer, job, one!, 3);
    expect(await waiting()).toEqual({ names: ['Two'], total: 1 });
    await move(recruiter, job, two!, 'Offer');
    expect(await waiting()).toEqual({ names: [], total: 0 });
  });

  test('the board shows each Application in its Stage, with its average Rating, Highlighted answers and markers', async () => {
    const company = await createCompany({ members: ['recruiter', 'interviewer'] });
    const { owner, recruiter, interviewer } = company;
    const city = question('short_text', 'City');
    const years = question('number', 'Years of experience');
    const level = { id: randomUUID(), label: 'Senior' };
    const levels = question('single_select', 'Level', { config: { options: [level, { id: randomUUID(), label: 'Junior' }] } });
    const job = await createJob(company, { questions: [city, years, levels], cvMode: 'required' });
    const rule = { id: randomUUID(), questionKey: years.key, outcome: 'flag', condition: { type: 'number', op: 'min', value: 3 } };
    await owner.api.ok('PUT', `${job.path}/screening-rules`, { rules: [rule] });
    await owner.api.ok('PUT', `${job.path}/requirements`, {
      requirements: [{ id: randomUUID(), text: 'Knows PostgreSQL', tier: 'must_have', keywords: ['postgresql'] }],
    });
    await owner.api.ok('PUT', `${job.path}/highlighted-questions`, { keys: [city.key, levels.key] });

    const cv = (skill: string) => `Software engineer with many years of experience in web applications for small companies, mostly working with ${skill}.`;
    const mona = await apply(job, {
      name: 'Mona Ali',
      answers: { [city.key]: 'Cairo', [years.key]: 5, [levels.key]: level.id },
      cvText: cv('PostgreSQL'),
    });
    const omar = await apply(job, { name: 'Omar Said', answers: { [years.key]: 1 }, cvText: cv('spreadsheets') });
    await rate(recruiter, job, mona, 5);
    await rate(interviewer, job, mona, 2);

    const boardOf = (person: Person) => person.api.ok('GET', `${job.path}/applications`);
    const stagesOn = (board: any) => Object.fromEntries(board.columns.map(({ name, applications }: any) => [name, namesIn(applications)]));
    const flag = { ruleId: rule.id, questionKey: years.key, questionLabel: 'Years of experience', reason: 'Years of experience was 1, minimum 3' };
    const monasCard = {
      id: mona.id,
      status: 'active',
      candidate: { name: 'Mona Ali', email: mona.email, phone: mona.phone },
      highlights: { [city.key]: { type: 'text', value: 'Cairo' }, [levels.key]: { type: 'select', labels: ['Senior'] } },
      rating: { average: 3.5, count: 2 },
      flags: [],
      missedMustHave: false,
    };
    const omarsCard = {
      id: omar.id,
      status: 'active',
      highlights: { [city.key]: null, [levels.key]: null },
      rating: { average: null, count: 0 },
      flags: [flag],
      missedMustHave: true,
    };

    for (const person of [owner, interviewer]) {
      const board = await boardOf(person);
      expect(stagesOn(board)).toEqual({ Applied: ['Omar Said', 'Mona Ali'], Screening: [], Interview: [], Offer: [], Rejected: [], Hired: [] });
      expect(board.columns[0].applications).toEqual([expect.objectContaining(omarsCard), expect.objectContaining(monasCard)]);
      expect(board.highlightedQuestions.map(({ label }: any) => label)).toEqual(['City', 'Level']);
    }
    // What can be highlighted is only for those who may choose it.
    expect((await boardOf(owner)).highlightQuestionChoices).toHaveLength(3);
    expect((await boardOf(interviewer)).highlightQuestionChoices).toBeNull();

    await move(recruiter, job, mona, 'Hired');
    await move(recruiter, job, omar, 'Interview');
    for (const person of [owner, interviewer]) {
      const board = await boardOf(person);
      expect(stagesOn(board)).toEqual({ Applied: [], Screening: [], Interview: ['Omar Said'], Offer: [], Rejected: [], Hired: ['Mona Ali'] });
      const cards = board.columns.flatMap((column: any) => column.applications);
      expect(cards).toEqual([
        expect.objectContaining({ ...omarsCard, stageId: stage(job, 'Interview').id }),
        expect.objectContaining({ ...monasCard, status: 'hired', stageId: stage(job, 'Hired').id }),
      ]);
    }
  });

  test('a Job is Quiet after 14 days without an Application, until it gets one or is reopened', async () => {
    const company = await createCompany({ members: ['interviewer'] });
    const { owner, interviewer } = company;
    const [quiet, quietest, applied, reopened] = [
      await createJob(company),
      await createJob(company),
      await createJob(company),
      await createJob(company),
    ];
    await applyInOrder(applied, ['Long ago']);
    makeJobOlder(quiet, { days: 14 });
    makeJobOlder(quietest, { days: 40 });
    makeJobOlder(applied, { days: 30 });
    makeJobOlder(reopened, { days: 20 });

    const jobsOn = async (person: Person) => {
      const { recentJobs, quietJobs } = await overviewOf(person, company);
      const slugs = (jobs: { slug: string }[]) => jobs.map(({ slug }) => slug);
      return { recent: slugs(recentJobs), quiet: quietJobs && { slugs: slugs(quietJobs.items), total: quietJobs.total } };
    };

    expect(await jobsOn(owner)).toEqual({
      recent: [],
      quiet: { slugs: [quietest.slug, applied.slug, reopened.slug, quiet.slug], total: 4 },
    });
    // An interviewer has no Quiet jobs, so the ones with the latest activity are under Recent jobs.
    expect(await jobsOn(interviewer)).toEqual({ recent: [quiet.slug, reopened.slug, applied.slug], quiet: undefined });

    await applyInOrder(applied, ['Just now']);
    await owner.api.ok('POST', `${reopened.path}/close`);
    await owner.api.ok('POST', `${reopened.path}/open`);
    const created = await createJob(company);

    const recent = [created.slug, reopened.slug, applied.slug];
    expect(await jobsOn(owner)).toEqual({ recent, quiet: { slugs: [quietest.slug, quiet.slug], total: 2 } });
    expect(await jobsOn(interviewer)).toEqual({ recent, quiet: undefined });
  });

  test('a Job just under 14 days old is not Quiet', async () => {
    const company = await createCompany();
    const job = await createJob(company);
    const sections = async () => {
      const { recentJobs, quietJobs } = await overviewOf(company.owner, company);
      return { recent: recentJobs.map(({ slug }: any) => slug), quiet: quietJobs.items.map(({ slug }: any) => slug) };
    };

    makeJobOlder(job, { days: 13, hours: 23 });
    expect(await sections()).toEqual({ recent: [job.slug], quiet: [] });
    makeJobOlder(job, { hours: 1 });
    expect(await sections()).toEqual({ recent: [], quiet: [job.slug] });
  });
});
