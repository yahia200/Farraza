/**
 * A Job that holds 100 Applications takes no more, and its page says so although the web server keeps it
 * (support/public-pages.ts). Nobody saves anything in the app there: the Applicants' own Sends refresh it.
 * Its managers see that it is full, and that a Job is getting full.
 */
import type { Page } from '@playwright/test';
import { STORAGE } from '../setup/settings.ts';
import { makeJobOlder } from '../support/ageing.ts';
import { ApiClient } from '../support/api.ts';
import { expect, test } from '../support/browser.ts';
import { PDF_CV } from '../support/cvs.ts';
import { apply, createCompany, createJob, question, submission, type Job } from '../support/data.ts';
import { fillJob } from '../support/fill-job.ts';
import { applyPage, fillContact, jobPage, next, openApplyForm, pickAndReadCv, pickFile, send, shown, step } from '../support/pages.ts';
import { companyPage, fillCache, openBoth, REFRESHED, watchPublicReads } from '../support/public-pages.ts';

const LIMIT = 100;
const FULL = "This job isn't taking more applications.";

/** The cached page still offers the form: whatever refreshes it comes after this. */
async function expectForm(page: Page, job: Job): Promise<void> {
  await page.goto(applyPage(job));
  await expect(page.getByRole('button', { name: 'Apply now' })).toBeVisible();
}

async function expectFullPage(page: Page, job: Job): Promise<void> {
  await expect(async () => {
    await page.goto(applyPage(job));
    await expect(shown(page, FULL)).toBeVisible({ timeout: 500 });
  }).toPass(REFRESHED);
  await expect(shown(page, job.title)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Apply now' })).toHaveCount(0);
  await expect(shown(page, "This job isn't accepting applications")).toHaveCount(0);
}

test.describe('a full Job', { tag: '@apply' }, () => {
  test('refuses a form that was opened before at Send, without an upload, and its page then says so', async ({ page, visitorAddress, newVisitor, faults }) => {
    const certificate = question('file', 'Certificate', { required: true, config: { kinds: ['document'], maxSizeMb: 5, maxDurationSeconds: null } });
    const job = await createJob(await createCompany(), { cvMode: 'required', questions: [certificate] });
    const visitor = (await newVisitor()).page;
    await fillCache(visitor, faults, job);
    const sent: string[] = [];
    page.on('request', (request) => {
      if (request.url().startsWith(`${STORAGE.endpoint}/${STORAGE.bucket}/`)) sent.push(request.url());
    });

    await openApplyForm(page, job);
    await pickAndReadCv(page, PDF_CV.path);
    for (let passed = 0; passed < 4; passed++) await next(page);
    await pickFile(page, 'Certificate', { name: 'diploma.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n') });
    fillJob(job, LIMIT);
    await expectForm(visitor, job);

    const calls = await faults.watch({ visitor: visitorAddress, method: 'POST', path: /\/(uploads|applications)$/ });
    await send(page);
    await expect(shown(page, FULL)).toBeVisible();
    expect(await calls.settled(), 'one link was asked for, for two files').toEqual([`POST ${job.publicPath}/uploads`]);
    expect(sent, 'files that went to the bucket').toEqual([]);

    await test.step('the answers are still there', async () => {
      await expect(step(page, 'Certificate').getByText('diploma.pdf')).toBeVisible();
      await page.getByRole('button', { name: 'Previous' }).click();
      await expect(page.getByRole('textbox', { name: "What's your phone number?" })).not.toHaveValue('');
    });

    await expectFullPage(visitor, job);
    await visitor.goto(companyPage(job.company));
    await expect(visitor.getByRole('link', { name: job.title })).toBeVisible();
  });

  test('refuses a form without files at Send, and its page then says so', async ({ page, newVisitor, faults }) => {
    const job = await createJob(await createCompany());
    const visitor = (await newVisitor()).page;
    await fillCache(visitor, faults, job);
    const applicant = submission();
    await openApplyForm(page, job);
    await fillContact(page, applicant);
    fillJob(job, LIMIT);
    await expectForm(visitor, job);

    await send(page);
    await expect(shown(page, FULL)).toBeVisible();
    await expect(page.getByRole('textbox', { name: "What's your phone number?" })).toHaveValue(applicant.phone);
    await expectFullPage(visitor, job);
  });

  test('the Applicant who sends the last Application sees "Application sent", and everyone else that the Job is full', async ({ page, newVisitor, faults }) => {
    const job = await createJob(await createCompany());
    const visitor = (await newVisitor()).page;
    fillJob(job, LIMIT - 1);
    await fillCache(visitor, faults, job);

    await openApplyForm(page, job);
    await fillContact(page, submission());
    await send(page);
    await expect(shown(page, 'Application sent')).toBeVisible();
    await expectFullPage(visitor, job);
    // The refresh is over by now, and it left this screen alone.
    await expect(shown(page, 'Application sent')).toBeVisible();
    await expect(shown(page, FULL)).toHaveCount(0);

    const late = await new ApiClient().call('POST', `${job.publicPath}/applications`, submission());
    expect(late).toEqual({ status: 409, body: { message: FULL, errorCode: 'job_full' } });
  });

  test('an Application to a Job with room leaves its page cached', async ({ page, newVisitor, faults }) => {
    const job = await createJob(await createCompany());
    const visitor = (await newVisitor()).page;
    fillJob(job, LIMIT - 2);
    await fillCache(visitor, faults, job);
    const reads = await watchPublicReads(faults, job.company);

    await openApplyForm(page, job);
    await fillContact(page, submission());
    await send(page);
    await expect(shown(page, 'Application sent')).toBeVisible();
    await openBoth(visitor, job);
    // The submit itself is a public route too.
    expect(await reads.settled()).toEqual([`POST ${job.publicPath}/applications`]);
  });
});

test.describe('a full Job in the dashboard', { tag: '@lists' }, () => {
  test('shows "Full" instead of "Open" in the job list, and is not a Quiet job', async ({ newVisitor }) => {
    const company = await createCompany();
    const [full, almost] = [await createJob(company), await createJob(company)];
    fillJob(full, LIMIT);
    fillJob(almost, LIMIT - 1);
    // Both had their last Application long enough ago to be Quiet.
    for (const job of [full, almost]) makeJobOlder(job, { days: 20 });

    const { page } = await newVisitor(company.owner);
    // A full Job counts as open in the filter.
    await page.goto(`/dashboard/${company.slug}/jobs?status=open`);
    const label = (job: Job, text: string) => page.getByRole('row').filter({ hasText: job.title }).getByText(text, { exact: true });
    await expect(label(full, 'Full')).toBeVisible();
    await expect(label(full, 'Open')).toHaveCount(0);
    await expect(label(almost, 'Open')).toBeVisible();
    await expect(label(almost, 'Full')).toHaveCount(0);

    const { quietJobs, recentJobs } = await company.owner.api.ok('GET', `${company.path}/overview`);
    expect(quietJobs).toEqual({ items: [{ title: almost.title, slug: almost.slug }], total: 1 });
    expect(recentJobs.map(({ slug }: { slug: string }) => slug)).toEqual([full.slug]);
  });

  test('says how close it is to the limit from 80 Applications on, and closes and reopens as before', async ({ newVisitor }) => {
    const job = await createJob(await createCompany());
    fillJob(job, 79);
    const { page } = await newVisitor(job.company.owner);
    const status = (text: string) => page.getByText(text, { exact: true }).filter({ visible: true });

    await page.goto(jobPage(job));
    await expect(status('Open')).toBeVisible();
    await expect(page.getByText('of 100 applications')).toHaveCount(0);

    await apply(job);
    await page.reload();
    await expect(status('80 of 100 applications')).toBeVisible();
    await expect(status('Open')).toBeVisible();

    // One over the limit, as when two people send at the same moment.
    fillJob(job, LIMIT + 1);
    await page.reload();
    await expect(status('100 of 100 applications')).toBeVisible();
    await expect(status('Full')).toBeVisible();
    await expect(status('Open')).toHaveCount(0);

    await page.getByRole('button', { name: 'Close job' }).click();
    await page.getByRole('alertdialog', { name: 'Close this job?' }).getByRole('button', { name: 'Close job' }).click();
    const reopen = page.getByRole('button', { name: 'Reopen job' });
    await expect(reopen).toBeVisible();
    await expect(status('Full')).toHaveCount(0);
    await reopen.click();
    await expect(status('Full')).toBeVisible();
  });
});
