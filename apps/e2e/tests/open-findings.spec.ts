/**
 * Problems the owner knows about and nobody has fixed yet, one test each (support/open-finding.ts). The
 * ids are from the audit ledger, .scratch/api-audit/ledger.md. A-45 and A-46 are left out: they depend on
 * timing, so they would look fixed by chance.
 */
import type { Page } from '@playwright/test';
import { PDF_CV } from '../support/cvs.ts';
import { addMember, apply, createCompany, createJob, question, requirement, saveRequirements, type Application, type Job } from '../support/data.ts';
import { startOutage } from '../support/embedder.ts';
import { openFinding } from '../support/open-finding.ts';
import { expect, test } from '../support/browser.ts';

const jobPage = (job: Job) => `/dashboard/${job.company.slug}/jobs/${job.slug}`;
/** A toast is a dialog named by its title. */
const toast = (page: Page, title: string | RegExp) => page.getByRole('dialog', { name: title });

test.describe('open findings', { tag: '@findings' }, () => {
  test("A-22: the second of two people who save a draft of one form removes the first one's questions", async ({ newVisitor }) => {
    const job = await createJob(await createCompany());
    const colleague = await addMember(job.company, 'recruiter');
    const first = (await newVisitor(job.company.owner)).page;
    const second = (await newVisitor(colleague)).page;
    const addQuestion = async (page: Page, label: string) => {
      await page.getByRole('button', { name: 'Add question' }).click();
      await page.getByRole('menuitem', { name: 'Short text' }).click();
      await page.getByRole('textbox', { name: 'Question', exact: true }).fill(label);
      await page.getByRole('button', { name: 'Save draft' }).click();
    };

    for (const page of [first, second]) {
      await page.goto(`${jobPage(job)}/form`);
      await expect(page.getByText('Published version 1')).toBeVisible();
    }
    await addQuestion(first, 'Which city do you live in?');
    await expect(toast(first, 'Draft saved')).toBeVisible();
    await addQuestion(second, 'When can you start?');
    const saved = toast(second, 'Draft saved');
    // The dashboard's email reminder and Next.js's route announcer are alerts too.
    const refused = second.getByRole('alert').filter({ hasText: /\S/, hasNotText: 'Confirm your email address' });
    await expect(saved.or(refused).first()).toBeVisible();
    const told = (await saved.isVisible()) ? 'saved' : 'refused';

    await first.reload();
    await expect(first.getByText('Draft has unpublished changes')).toBeVisible();
    const questions = first.getByRole('button', { name: /\(Short text\)/ });
    await openFinding('A-22', {
      today: async () => {
        expect(told).toBe('saved');
        await expect(questions).toHaveText([/When can you start\?/]);
      },
      fixed: async () => {
        expect(told).toBe('refused');
        await expect(questions).toHaveText([/Which city do you live in\?/]);
      },
    });
  });

  test("A-25: the second of two people who save the Requirements removes the first one's addition", async ({ newVisitor }) => {
    const job = await createJob(await createCompany(), { cvMode: 'optional' });
    const colleague = await addMember(job.company, 'recruiter');
    const first = (await newVisitor(job.company.owner)).page;
    const second = (await newVisitor(colleague)).page;
    const addRequirement = async (page: Page, text: string) => {
      await page.getByRole('button', { name: 'Add requirement' }).click();
      await page.getByRole('textbox', { name: 'What the candidate should have' }).fill(text);
      await page.getByRole('button', { name: 'Save changes' }).click();
    };

    for (const page of [first, second]) {
      await page.goto(`${jobPage(job)}/settings`);
      await expect(page.getByText('No requirements yet.')).toBeVisible();
    }
    await addRequirement(first, 'Has run PostgreSQL in production');
    await expect(toast(first, 'Settings saved')).toBeVisible();
    await addRequirement(second, 'Speaks German');
    const answer = toast(second, /^(Settings saved|Couldn't save the requirements)$/);
    await expect(answer).toBeVisible();
    const told = await answer.innerText();

    await first.reload();
    const requirements = first.getByRole('button', { name: /^Requirement \d+:/ });
    await openFinding('A-25', {
      today: async () => {
        expect(told).toContain('Settings saved');
        await expect(requirements).toHaveText([/Speaks German/]);
      },
      fixed: async () => {
        expect(told).toContain("Couldn't save the requirements");
        await expect(requirements).toHaveText([/Has run PostgreSQL in production/]);
      },
    });
  });

  test('A-30: an application whose reply is lost, sent again, says that the CV failed', async ({ page, visitorAddress, faults }) => {
    const job = await createJob(await createCompany(), { cvMode: 'required' });
    const next = page.getByRole('button', { name: 'Next' });
    const send = page.getByRole('button', { name: 'Send application' });
    await page.goto(`/${job.company.slug}/${job.slug}`);
    await page.getByRole('button', { name: 'Apply now' }).click();
    await page.getByLabel('Drag a file here, or browse').setInputFiles(PDF_CV.path);
    await expect(page.getByText('uploaded')).toBeVisible();
    await next.click();
    await page.getByRole('textbox', { name: "What's your full name?" }).fill(PDF_CV.name);
    await next.click();
    await page.getByRole('textbox', { name: "What's your email address?" }).fill(PDF_CV.email);
    await next.click();
    await page.getByRole('textbox', { name: "What's your phone number?" }).fill(PDF_CV.phone);

    const lost = await faults.dropReply({ visitor: visitorAddress, path: /\/applications$/ });
    await send.click();
    await expect(page.getByText("We couldn't send your application. Check your connection and try again.")).toBeVisible();
    expect(await lost.settled()).toEqual([`POST ${job.publicPath}/applications`]);
    await lost.remove();
    const board = await job.company.owner.api.ok('GET', `${job.path}/applications`);
    const names = board.columns.flatMap((column: any) => column.applications.map(({ candidate }: any) => candidate.name));
    expect(names, 'the Application exists').toEqual([PDF_CV.name]);

    await send.click();
    await openFinding('A-30', {
      today: () => expect(page.getByText("Your CV couldn't be attached to this application. Upload it again and resubmit.")).toBeVisible(),
      fixed: () => expect(page.getByText(/already (have your application|applied for this job)/)).toBeVisible(),
    });
  });

  test('A-37: a note whose reply is lost, sent again, is there twice', async ({ newVisitor, faults }) => {
    const job = await createJob(await createCompany());
    const application = await apply(job);
    const { page, address } = await newVisitor(job.company.owner);
    await page.goto(`${jobPage(job)}/candidates/${application.id}`);
    const box = page.getByRole('textbox', { name: 'Add a note' });
    const post = `POST ${job.path}/applications/${application.id}/notes`;

    await box.fill('Call her on Sunday.');
    const lost = await faults.dropReply({ visitor: address, path: /\/notes$/ });
    await page.getByRole('button', { name: 'Add note' }).click();
    await expect(toast(page, "Couldn't add the note")).toContainText('Check your connection and try again.');
    await expect(box).toHaveValue('Call her on Sunday.');
    expect(await lost.settled()).toEqual([post]);
    await lost.remove();

    const again = await faults.watch({ visitor: address, path: /\/notes$/ });
    await page.getByRole('button', { name: 'Add note' }).click();
    await expect.poll(() => again.requests()).toEqual([post]);
    await again.settled();
    await page.reload();
    const notes = page.getByRole('listitem').filter({ hasText: 'Call her on Sunday.' });
    await openFinding('A-37', {
      today: () => expect(notes, 'two notes').toHaveCount(2),
      fixed: () => expect(notes, 'one note').toHaveCount(1),
    });
  });

  test('A-39: a refused save of Screening rules throws the unsaved rules away', async ({ newVisitor }) => {
    const remote = question('yes_no', 'Can you work remotely?');
    const licence = question('yes_no', 'Do you have a driving licence?');
    const job = await createJob(await createCompany(), { questions: [remote, licence] });
    const colleague = await addMember(job.company, 'recruiter');
    const { page } = await newVisitor(colleague);
    await page.goto(`${jobPage(job)}/settings`);
    const rules = page.getByRole('button', { name: /^Rule \d+:/ });
    for (const { label } of [remote, licence]) {
      await page.getByRole('button', { name: 'Add rule' }).click();
      await page.getByRole('menuitem', { name: label }).click();
    }
    await expect(rules).toHaveText([/Can you work remotely\?/, /Do you have a driving licence\?/]);

    const { api } = job.company.owner;
    await api.ok('PUT', `${job.path}/form`, { fields: [remote], cvMode: 'off' });
    await api.ok('POST', `${job.path}/form/publish`);
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(toast(page, "Couldn't save the screening rules")).toBeVisible();

    await openFinding('A-39', {
      today: async () => {
        await expect(page.getByText('No screening rules yet.')).toBeVisible();
        await expect(rules).toHaveCount(0);
      },
      // The second one's question is gone, so its card can't be named by it any more.
      fixed: () => expect(rules).toHaveText([/Can you work remotely\?/, /^Rule 2:/]),
    });
  });

  test('A-41: a Re-check while the embedder is down removes the scores that were there', async () => {
    const postgres = requirement('Has run PostgreSQL in production', 'postgresql');
    const job = await createJob(await createCompany(), { cvMode: 'required', requirements: [postgres] });
    const applications = [await apply(job, { name: 'Mona Ali' }), await apply(job, { name: 'Karim Nabil' })];
    const { api } = job.company.owner;
    const matches = () =>
      Promise.all(applications.map(async ({ id }: Application) => (await api.ok('GET', `${job.path}/applications/${id}`)).embeddingMatch));
    const states = async () => (await matches()).map(({ state }) => state);
    // The queue is shared with the tests that run at the same time.
    await expect.poll(states, { timeout: 20_000 }).toEqual([{ status: 'scored' }, { status: 'scored' }]);

    // The CVs have their vectors already. Only the changed Requirements are sent to the embedder again.
    const outage = await startOutage();
    await saveRequirements(job, [postgres, requirement(`Has set up servers with Terraform ${outage.word}`, 'terraform')]);
    const before = await matches();
    expect(before, 'the change alone leaves the scores').toMatchObject(applications.map(() => ({ state: { status: 'scored' } })));

    await api.ok('POST', `${job.path}/recheck`);
    // A run that ends with an error is tried twice more, 5 and 10 seconds later.
    await expect.poll(async () => (await api.ok('GET', `${job.path}/recheck/status`)).state, { timeout: 30_000 }).toBe('idle');
    const after = await matches();
    await outage.end();

    await openFinding('A-41', {
      today: async () => {
        const wiped = { status: 'not_scored', reason: 'embedder_failed' };
        expect(after.map(({ state }) => state)).toEqual([wiped, wiped]);
      },
      fixed: async () => expect(after).toEqual(before),
    });
  });

  test('A-59: a Job title whose reply is lost is saved, but the public page keeps the old one', async ({ page: applicant, newVisitor, faults }) => {
    const job = await createJob(await createCompany());
    const publicPage = `/${job.company.slug}/${job.slug}`;
    const renamed = `${job.title} Renamed`;
    const reads = await faults.watch({ company: job.company.slug, path: new RegExp(`^${job.publicPath}$`) });
    for (let visit = 1; visit <= 2; visit++) {
      await applicant.goto(publicPage);
      await expect(applicant.getByText(job.title, { exact: true }).filter({ visible: true })).toBeVisible();
    }
    expect(await reads.settled(), 'the second visit came from the cache').toEqual([`GET ${job.publicPath}`]);

    const { page, address } = await newVisitor(job.company.owner);
    await page.goto(jobPage(job));
    await page.getByRole('textbox', { name: 'Job title' }).fill(renamed);
    const lost = await faults.dropReply({ visitor: address, method: 'PATCH' });
    await page.getByRole('button', { name: 'Save changes' }).click();
    expect(await lost.settled()).toEqual([`PATCH ${job.path}`]);
    expect((await job.company.owner.api.ok('GET', job.path)).title, 'the title is saved').toBe(renamed);

    /** Each try loads the page anew: a refreshed one may be a second late (apps/web/lib/public-jobs.ts). */
    const expectTitle = (title: string) =>
      expect(async () => {
        await applicant.goto(publicPage);
        await expect(applicant.getByText(title, { exact: true }).filter({ visible: true })).toBeVisible({ timeout: 500 });
      }).toPass({ timeout: 5_000 });
    await openFinding('A-59', { today: () => expectTitle(job.title), fixed: () => expectTitle(renamed) });
  });

  test('A-61: a sign-out that the API answers with a 503 looks done, and the session still works', async ({ newVisitor, faults }) => {
    const acme = await createCompany();
    const { page, address } = await newVisitor(acme.owner);
    await page.goto(`/dashboard/${acme.slug}`);
    await expect(page.getByRole('heading', { name: acme.name, level: 1 })).toBeVisible();

    const down = await faults.answer({ visitor: address, path: /\/auth\/sign-out$/ }, 503);
    await page.getByRole('button', { name: acme.owner.email }).click();
    await page.getByRole('menuitem', { name: 'Sign out' }).click();
    const signInPage = page.getByRole('heading', { name: 'Welcome back' });
    await expect(signInPage.or(toast(page, "Couldn't sign you out"))).toBeVisible();
    expect(await down.requests()).toEqual(['POST /auth/sign-out']);

    // The owner hasn't chosen the fix, so it is only this: the two are not true together any more.
    const seen = async () => ({
      looksSignedOut: await signInPage.isVisible(),
      sessionWorks: (await acme.owner.api.call('GET', '/companies')).status === 200,
    });
    const both = { looksSignedOut: true, sessionWorks: true };
    await openFinding('A-61', {
      today: () => expect.poll(seen).toEqual(both),
      fixed: () => expect.poll(seen).not.toEqual(both),
    });
  });
});
