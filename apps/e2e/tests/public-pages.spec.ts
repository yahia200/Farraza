/**
 * The public pages of a Company show a change at once, although the web server keeps them
 * (support/public-pages.ts). Changes are made in the browser, because the web app is what refreshes them.
 */
import { expect, signIn, test } from '../support/browser.ts';
import { createCompany, createJob } from '../support/data.ts';
import { LOGO } from '../support/logo.ts';
import { applyPage, fillContact, jobPage, next, openApplyForm, shown, toast } from '../support/pages.ts';
import { coloredFrame, companyPage, fillCache, logo, openBoth, watchPublicReads } from '../support/public-pages.ts';

test.describe('public pages', { tag: '@public-pages' }, () => {
  test('closing a Job takes it off both pages, and reopening brings it back', async ({ page: applicant, newVisitor, faults }) => {
    const job = await createJob(await createCompany());
    const { page } = await newVisitor(job.company.owner);
    await fillCache(applicant, faults, job);

    await page.goto(jobPage(job));
    await page.getByRole('button', { name: 'Close job' }).click();
    await page.getByRole('alertdialog', { name: 'Close this job?' }).getByRole('button', { name: 'Close job' }).click();
    await expect(toast(page, 'Job closed')).toBeVisible();
    await applicant.goto(companyPage(job.company));
    await expect(applicant.getByText('No open positions right now')).toBeVisible();
    await expect(applicant.getByRole('link', { name: job.title })).toHaveCount(0);
    await applicant.goto(applyPage(job));
    await expect(shown(applicant, "This job isn't accepting applications")).toBeVisible();

    await page.getByRole('button', { name: 'Reopen job' }).click();
    await expect(toast(page, 'Job reopened')).toBeVisible();
    await openBoth(applicant, job);
    await expect(applicant.getByRole('button', { name: 'Apply now' })).toBeVisible();
  });

  test('a new Job title shows at once', async ({ page: applicant, newVisitor, faults }) => {
    const job = await createJob(await createCompany());
    const { page } = await newVisitor(job.company.owner);
    await fillCache(applicant, faults, job);

    await page.goto(jobPage(job));
    await page.getByRole('textbox', { name: 'Job title' }).fill('Night shift engineer');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(toast(page, 'Job saved')).toBeVisible();

    await openBoth(applicant, { ...job, title: 'Night shift engineer' });
    await expect(shown(applicant, job.title)).toHaveCount(0);
  });

  test('a new Company name, color and logo show at once', async ({ page: applicant, newVisitor, faults }) => {
    const job = await createJob(await createCompany());
    const { company } = job;
    const { page } = await newVisitor(company.owner);
    const frame = coloredFrame(applicant);
    const renamed = `${company.name} Renamed`;
    await fillCache(applicant, faults, job);
    await page.goto(`/dashboard/${company.slug}/settings`);

    // Each is saved alone: one refresh must not hide that another is missing.
    const save = async () => {
      await page.getByRole('button', { name: 'Save changes' }).click();
      await expect(toast(page, 'Settings saved')).toBeVisible();
      // Without the toast of this save, for the next one.
      await page.reload();
    };
    const onBothPages = async (check: () => Promise<void>) => {
      for (const address of [companyPage(company), applyPage(job)]) {
        await applicant.goto(address);
        await test.step(address, check);
      }
    };

    await test.step('name', async () => {
      await page.getByRole('textbox', { name: 'Company name' }).fill(renamed);
      await save();
      await onBothPages(() => expect(shown(applicant, renamed)).toBeVisible());
    });

    await test.step('color', async () => {
      await page.getByRole('button', { name: 'Brand color' }).click();
      await page.getByRole('textbox', { name: 'Hex color' }).fill('#0a7d32');
      await page.keyboard.press('Escape');
      await save();
      await onBothPages(() => expect(frame).toHaveCSS('background-color', 'rgb(10, 125, 50)'));
    });

    await test.step('logo', async () => {
      const choosing = page.waitForEvent('filechooser');
      await page.getByRole('button', { name: 'Upload image' }).click();
      await (await choosing).setFiles(LOGO);
      await save();
      await onBothPages(() => expect(logo(applicant)).toHaveCount(1));
    });
  });

  test('a saved draft stays hidden, and publishing shows it', async ({ page: applicant, newVisitor }) => {
    const job = await createJob(await createCompany());
    const { page } = await newVisitor(job.company.owner);
    const label = 'Which city do you live in?';
    /** Up to the phone number, the last step of a form without questions. */
    const answerContactSteps = async () => {
      await openApplyForm(applicant, job);
      await fillContact(applicant, { name: 'Mona Ali', email: 'mona@example.test', phone: '+201001234567' });
    };

    await page.goto(`${jobPage(job)}/form`);
    await page.getByRole('button', { name: 'Add question' }).click();
    await page.getByRole('menuitem', { name: 'Short text' }).click();
    await page.getByRole('textbox', { name: 'Question', exact: true }).fill(label);
    await page.getByRole('button', { name: 'Save draft' }).click();
    await expect(toast(page, 'Draft saved')).toBeVisible();

    // The first visit of all, so this page is no older copy that merely hides the draft.
    await answerContactSteps();
    await expect(applicant.getByRole('button', { name: 'Send application' })).toBeVisible();
    // The page holds the questions of all steps. `includes`, or a failure prints the whole page.
    expect((await applicant.content()).includes(label), 'the draft is in the page').toBe(false);

    await page.getByRole('button', { name: 'Publish', exact: true }).click();
    await page.getByRole('alertdialog', { name: 'Publish this form?' }).getByRole('button', { name: 'Publish' }).click();
    await expect(toast(page, 'Form published')).toBeVisible();
    await answerContactSteps();
    expect((await applicant.content()).includes(label), 'the published form is in the page').toBe(true);
    await next(applicant);
    await expect(applicant.getByRole('textbox', { name: label })).toBeVisible();
  });

  test("one Company's sign-in and saves leave another's pages cached", async ({ page: applicant, newVisitor, faults }) => {
    const [company, otherCompany] = await Promise.all([createCompany(), createCompany()]);
    const [job, otherJob] = await Promise.all([createJob(company), createJob(otherCompany)]);
    await fillCache(applicant, faults, job);
    await fillCache(applicant, faults, otherJob);
    const reads = await watchPublicReads(faults, company);
    const otherReads = await watchPublicReads(faults, otherCompany);

    const { page } = await newVisitor();
    await page.goto('/sign-in');
    await signIn(page, company.owner);
    await expect(page.getByRole('heading', { name: company.name, level: 1 })).toBeVisible();
    await page.goto(jobPage(job));
    await page.getByRole('textbox', { name: 'Job title' }).fill('Night shift engineer');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(toast(page, 'Job saved')).toBeVisible();
    await page.goto(`/dashboard/${company.slug}/settings`);
    await page.getByRole('textbox', { name: 'Company name' }).fill(`${company.name} Renamed`);
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(toast(page, 'Settings saved')).toBeVisible();

    // Another visitor, so that no browser can have kept a page.
    const visitor = (await newVisitor()).page;
    await openBoth(visitor, { ...job, title: 'Night shift engineer' });
    expect(await reads.settled(), "the saves refreshed the Company's own pages").toHaveLength(3);
    await openBoth(visitor, otherJob);
    expect(await otherReads.settled()).toEqual([]);
  });

  test("the saves of someone outside the Company leave its pages cached", async ({ page: applicant, newVisitor, faults }) => {
    const company = await createCompany({ members: ['admin'] });
    const job = await createJob(company);
    await fillCache(applicant, faults, job);
    const { page, context } = await newVisitor(company.admin);
    const settings = await context.newPage();
    await page.goto(jobPage(job));
    await page.getByRole('textbox', { name: 'Job title' }).fill('Never saved');
    await settings.goto(`/dashboard/${company.slug}/settings`);
    await settings.getByRole('textbox', { name: 'Company name' }).fill('Never saved');
    // Removed with both forms open, so this is now a stranger who can still send the saves.
    await company.owner.api.ok('DELETE', `${company.path}/members/${company.admin.id}`);

    const reads = await watchPublicReads(faults, company);
    // Another visitor, so that no browser can have kept a page.
    const visitor = (await newVisitor()).page;
    const save = (tab: typeof page) => tab.getByRole('button', { name: 'Save changes' }).click();
    const jobNotSaved = toast(page, "Couldn't save the job");

    await test.step('refused by the API', async () => {
      await save(page);
      await expect(jobNotSaved.filter({ hasText: 'Something went wrong. Please try again.' })).toBeVisible();
      await save(settings);
      await expect(settings.getByText('Something went wrong. Please try again.', { exact: true })).toBeVisible();
      await openBoth(visitor, job);
      expect(await reads.settled()).toEqual([]);
    });

    await test.step('with a cookie that cannot be sent on, so the API is never asked', async () => {
      // The web server decodes them: a line break, which `Headers` refuses, and two that only `fetch` does.
      for (const value of ['a%0Ab', 'a%01b', 'a%7Fb']) {
        await test.step(value, async () => {
          await context.addCookies(company.admin.api.browserCookies().map((cookie) => ({ ...cookie, value })));
          // The toast of the value before may still be there, so wait for the answer to this save.
          const answered = page.waitForResponse((response) => response.request().method() === 'POST');
          await save(page);
          await answered;
          await expect(jobNotSaved.filter({ hasText: 'Check your connection and try again.' }).first()).toBeVisible();
          await openBoth(visitor, job);
          expect(await reads.settled()).toEqual([]);
        });
      }
    });
  });
});
