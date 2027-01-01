/** What a person sees when the web app's call to the API fails, is slow or loses its reply (support/faults.ts). */
import type { Page } from '@playwright/test';
import { apply, applyInOrder, createCompany, createJob, createUser } from '../support/data.ts';
import { LOGO } from '../support/logo.ts';
import { linkIn, waitForEmail } from '../support/mail.ts';
import { applyPage, jobPage, nameCompany, openApplyForm, shown, shownSlug, toast } from '../support/pages.ts';
import { coloredFrame, companyPage, fillCache, logo, REFRESHED } from '../support/public-pages.ts';
import { expect, newUser, signUp, test } from '../support/browser.ts';

const CONNECTION = 'Check your connection and try again.';
const MAY_HAVE_WORKED = 'This may have worked. Reload the page and check before you try again.';

/** By its whole text: the dashboard's email reminder and Next.js's route announcer are alerts too. */
const alert = (page: Page, text: string) => page.getByRole('alert').getByText(text, { exact: true }).filter({ visible: true });

test.describe('failed calls', { tag: '@failed-calls' }, () => {
  test('a page that cannot load says so beside the sidebar, and "Try again" loads it', async ({ newVisitor, faults }) => {
    const acme = await createCompany();
    const { page, address } = await newVisitor(acme.owner);
    await page.goto(`/dashboard/${acme.slug}`);
    await expect(page.getByRole('heading', { name: acme.name, level: 1 })).toBeVisible();
    await page.evaluate(() => Object.assign(window, { notReloaded: true }));

    const down = await faults.refuse({ visitor: address });
    await page.getByRole('link', { name: 'Members', exact: true }).click();
    await expect(page.getByRole('heading', { name: "We couldn't load this page" })).toBeVisible();
    await expect(alert(page, 'Something went wrong on our side. Wait a moment, then try again.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Jobs', exact: true })).toBeVisible();

    await down.remove();
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByRole('heading', { name: 'Members', level: 1 })).toBeVisible();
    await expect(page.getByText(acme.owner.email).filter({ visible: true }).first()).toBeVisible();
    expect(await page.evaluate(() => 'notReloaded' in window)).toBe(true);
  });

  test.describe('a failed save keeps what was typed, and saves on the next try', () => {
    test('Job details', async ({ newVisitor, faults }) => {
      const job = await createJob(await createCompany());
      const { page, address } = await newVisitor(job.company.owner);
      await page.goto(jobPage(job));
      const title = page.getByRole('textbox', { name: 'Job title' });
      const description = page.getByRole('textbox', { name: 'Description' });
      await title.fill('Night shift engineer');
      await description.fill('You keep the site running at night.');

      const down = await faults.refuse({ visitor: address, method: 'PATCH' });
      await page.getByRole('button', { name: 'Save changes' }).click();
      await expect(toast(page, "Couldn't save the job")).toContainText(MAY_HAVE_WORKED);
      await expect(title).toHaveValue('Night shift engineer');
      await expect(description).toHaveValue('You keep the site running at night.');
      expect(await down.requests()).toEqual([`PATCH ${job.path}`]);

      await down.remove();
      await page.getByRole('button', { name: 'Save changes' }).click();
      await expect(toast(page, 'Job saved')).toBeVisible();
      await page.reload();
      await expect(title).toHaveValue('Night shift engineer');
      await expect(description).toHaveValue('You keep the site running at night.');
    });

    test('a draft form', async ({ newVisitor, faults }) => {
      const job = await createJob(await createCompany());
      const { page, address } = await newVisitor(job.company.owner);
      await page.goto(`${jobPage(job)}/form`);
      await page.getByRole('button', { name: 'Add question' }).click();
      await page.getByRole('menuitem', { name: 'Short text' }).click();
      const label = page.getByRole('textbox', { name: 'Question', exact: true });
      await label.fill('Which city do you live in?');

      const down = await faults.refuse({ visitor: address, method: 'PUT' });
      await page.getByRole('button', { name: 'Save draft' }).click();
      await expect(toast(page, 'Couldn’t save the draft')).toContainText(CONNECTION);
      await expect(label).toHaveValue('Which city do you live in?');
      await expect(page.getByText('Unsaved changes')).toBeVisible();
      expect(await down.requests()).toEqual([`PUT ${job.path}/form`]);

      await down.remove();
      await page.getByRole('button', { name: 'Save draft' }).click();
      await expect(toast(page, 'Draft saved')).toBeVisible();
      await page.reload();
      await expect(page.getByRole('button', { name: 'Which city do you live in?' })).toBeVisible();
      await expect(page.getByText('Draft has unpublished changes')).toBeVisible();
    });

    test('the name of a new Company', async ({ newVisitor, faults }) => {
      const user = await createUser('Salma Adel', { verified: true });
      const { page, address } = await newVisitor(user);
      const name = `Riverbank ${user.id.slice(0, 8)}`;
      await page.goto('/companies/new');
      const companyName = page.getByRole('textbox', { name: 'Company name' });
      await companyName.fill(name);

      const down = await faults.refuse({ visitor: address, path: /^\/company-creation\/address$/ });
      await page.getByRole('button', { name: 'Continue' }).click();
      await expect(alert(page, CONNECTION)).toBeVisible();
      await expect(companyName).toHaveValue(name);

      await down.remove();
      await page.getByRole('button', { name: 'Continue' }).click();
      expect(await shownSlug(page)).toBe(name.toLowerCase().replace(' ', '-'));
      await expect(alert(page, CONNECTION)).toHaveCount(0);
    });

    test('Company settings', async ({ newVisitor, faults }) => {
      const acme = await createCompany();
      const { page, address } = await newVisitor(acme.owner);
      await page.goto(`/dashboard/${acme.slug}/settings`);
      const name = page.getByRole('textbox', { name: 'Company name' });
      const renamed = `${acme.name} Renamed`;
      await name.fill(renamed);

      const down = await faults.refuse({ visitor: address, method: 'PATCH' });
      await page.getByRole('button', { name: 'Save changes' }).click();
      await expect(alert(page, MAY_HAVE_WORKED)).toBeVisible();
      await expect(name).toHaveValue(renamed);
      expect(await down.requests()).toEqual([`PATCH ${acme.path}`]);

      await down.remove();
      await page.getByRole('button', { name: 'Save changes' }).click();
      await expect(toast(page, 'Settings saved')).toBeVisible();
      await expect(alert(page, MAY_HAVE_WORKED)).toHaveCount(0);
      await page.reload();
      await expect(name).toHaveValue(renamed);
    });

    test('a note', async ({ newVisitor, faults }) => {
      const job = await createJob(await createCompany());
      const application = await apply(job);
      const { page, address } = await newVisitor(job.company.owner);
      await page.goto(`${jobPage(job)}/candidates/${application.id}`);
      const note = page.getByRole('textbox', { name: 'Add a note' });
      const inTheTimeline = page.getByRole('listitem').filter({ hasText: 'Call her on Sunday.' });
      await note.fill('Call her on Sunday.');

      const down = await faults.refuse({ visitor: address, path: /\/notes$/ });
      await page.getByRole('button', { name: 'Add note' }).click();
      await expect(toast(page, "Couldn't add the note")).toContainText(CONNECTION);
      await expect(note).toHaveValue('Call her on Sunday.');
      await expect(inTheTimeline).toHaveCount(0);
      expect(await down.requests()).toEqual([`POST ${job.path}/applications/${application.id}/notes`]);

      await down.remove();
      await page.getByRole('button', { name: 'Add note' }).click();
      await expect(inTheTimeline).toHaveCount(1);
      await expect(note).toHaveValue('');
      await page.reload();
      await expect(inTheTimeline).toHaveCount(1);
    });

    test("a Member's role", async ({ newVisitor, faults }) => {
      const acme = await createCompany({ members: ['recruiter'] });
      const { page, address } = await newVisitor(acme.owner);
      await page.goto(`/dashboard/${acme.slug}/members`);
      const row = page.getByRole('row').filter({ hasText: acme.recruiter.email });
      const makeInterviewer = async () => {
        await row.getByRole('button', { name: `Actions for ${acme.recruiter.name}` }).click();
        await page.getByRole('menuitem', { name: 'Change role' }).click();
        await page.getByRole('menuitemradio', { name: 'Interviewer' }).click();
      };

      const down = await faults.refuse({ visitor: address, method: 'PATCH' });
      await makeInterviewer();
      await expect(toast(page, "Couldn't change the role")).toContainText(CONNECTION);
      await expect(row).toContainText('Recruiter');
      expect(await down.requests()).toEqual([`PATCH ${acme.path}/members/${acme.recruiter.id}`]);

      await down.remove();
      await makeInterviewer();
      await expect(toast(page, 'Role changed')).toBeVisible();
      await expect(row).toContainText('Interviewer');
    });
  });

  test.describe('the account pages say that the call failed, and work on the next try', () => {
    test('sign-in', async ({ page, visitorAddress, faults }) => {
      const user = await createUser('Salma Adel');
      await page.goto('/sign-in');
      const email = page.getByRole('textbox', { name: 'Email' });
      const password = page.getByRole('textbox', { name: 'Password' });
      const submit = page.getByRole('button', { name: 'Sign in', exact: true });
      await email.fill(user.email);
      await password.fill(user.password);

      const down = await faults.refuse({ visitor: visitorAddress });
      await submit.click();
      await expect(alert(page, `We couldn't sign you in. ${CONNECTION}`)).toBeVisible();
      await expect(email).toHaveValue(user.email);
      await expect(password).toHaveValue(user.password);
      expect(await down.requests()).toEqual(['POST /auth/sign-in']);

      await down.remove();
      await submit.click();
      await expect(page.getByRole('heading', { name: 'Welcome, Salma!' })).toBeVisible();
    });

    test('sign-up', async ({ page, visitorAddress, faults }) => {
      const user = newUser();
      const down = await faults.refuse({ visitor: visitorAddress });
      await signUp(page, user);
      await expect(alert(page, `We couldn't create your account. ${CONNECTION}`)).toBeVisible();
      await expect(page.getByRole('textbox', { name: 'Name' })).toHaveValue(user.name);
      await expect(page.getByRole('textbox', { name: 'Email' })).toHaveValue(user.email);
      await expect(page.getByRole('textbox', { name: 'Password' })).toHaveValue(user.password);
      expect(await down.requests()).toEqual(['POST /auth/sign-up']);

      await down.remove();
      await page.getByRole('button', { name: 'Create account' }).click();
      await expect(page.getByRole('heading', { name: 'Welcome, Salma!' })).toBeVisible();
    });

    test('forgot and reset password', async ({ page, visitorAddress, faults }) => {
      const user = await createUser('Salma Adel');
      await page.goto('/forgot-password');
      const email = page.getByRole('textbox', { name: 'Email' });
      await email.fill(user.email);
      const noLink = await faults.refuse({ visitor: visitorAddress });
      await page.getByRole('button', { name: 'Send me a link' }).click();
      await expect(alert(page, `We couldn't send the link. ${CONNECTION}`)).toBeVisible();
      await expect(email).toHaveValue(user.email);
      await expect(page.getByText('Check your email')).toHaveCount(0);
      expect(await noLink.requests()).toEqual(['POST /auth/password/forgot']);

      await noLink.remove();
      await page.getByRole('button', { name: 'Send me a link' }).click();
      await expect(page.getByText('Check your email')).toBeVisible();

      await page.goto(linkIn(await waitForEmail(user.email, 'Reset your password')));
      const password = page.getByRole('textbox', { name: 'New password' });
      const submit = page.getByRole('button', { name: 'Set password and sign in' });
      await password.fill('another-long-password');
      const notSet = await faults.refuse({ visitor: visitorAddress });
      await submit.click();
      await expect(alert(page, `We couldn't set your password. ${CONNECTION}`)).toBeVisible();
      await expect(page.getByRole('link', { name: 'Ask for a new link' })).toHaveCount(0);
      await expect(password).toHaveValue('another-long-password');
      expect(await notSet.requests()).toEqual(['POST /auth/password/reset']);

      await notSet.remove();
      await submit.click();
      await expect(page.getByRole('heading', { name: 'Welcome, Salma!' })).toBeVisible();
    });
  });

  test.describe('a lost reply', () => {
    test('to creating a Company says that it may have worked, and it did, once', async ({ newVisitor, faults }) => {
      const user = await createUser('Salma Adel', { verified: true });
      const { page, address } = await newVisitor(user);
      const name = `Riverbank ${user.id.slice(0, 8)}`;
      await page.goto('/onboarding');
      await page.getByRole('radio', { name: "I'm setting up my company" }).click();
      const slug = await nameCompany(page, name);

      const lost = await faults.dropReply({ visitor: address, method: 'POST' });
      await page.getByRole('button', { name: 'Create company' }).click();
      await expect(alert(page, MAY_HAVE_WORKED)).toBeVisible();
      expect(await shownSlug(page)).toBe(slug);
      expect(await lost.settled()).toEqual(['POST /companies']);

      expect((await user.api.ok('GET', '/companies')).map((company: { name: string }) => company.name)).toEqual([name]);
      // Whoever presses again anyway gets no second one, and is led to the first.
      await lost.remove();
      await page.getByRole('button', { name: 'Create company' }).click();
      await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
    });

    test('to creating a Job says that it may have worked, and it did, once', async ({ newVisitor, faults }) => {
      const acme = await createCompany();
      const { page, address } = await newVisitor(acme.owner);
      await page.goto(`/dashboard/${acme.slug}/jobs`);
      await page.getByRole('button', { name: 'New job' }).first().click();
      const dialog = page.getByRole('dialog', { name: 'New job' });
      const title = dialog.getByRole('textbox', { name: 'Job title' });
      await title.fill('Backend Developer');

      const lost = await faults.dropReply({ visitor: address, method: 'POST' });
      await dialog.getByRole('button', { name: 'Create job' }).click();
      await expect(dialog.getByRole('alert')).toHaveText(MAY_HAVE_WORKED);
      await expect(title).toHaveValue('Backend Developer');
      expect(await lost.settled()).toEqual([`POST ${acme.path}/jobs`]);

      await page.reload();
      await expect(page.getByRole('link', { name: 'Backend Developer' })).toHaveCount(1);
    });

    test('to closing a Job still takes its public page down', async ({ page: applicant, newVisitor, faults }) => {
      const job = await createJob(await createCompany());
      await fillCache(applicant, faults, job);

      const { page, address } = await newVisitor(job.company.owner);
      await page.goto(jobPage(job));
      const lost = await faults.dropReply({ visitor: address, method: 'POST' });
      await page.getByRole('button', { name: 'Close job' }).click();
      await page.getByRole('alertdialog', { name: 'Close this job?' }).getByRole('button', { name: 'Close job' }).click();
      await expect(toast(page, "Couldn't change the job's status")).toContainText(MAY_HAVE_WORKED);
      expect(await lost.requests()).toEqual([`POST ${job.path}/close`]);

      await expect(async () => {
        await applicant.goto(applyPage(job));
        await expect(shown(applicant, "This job isn't accepting applications")).toBeVisible({ timeout: 500 });
      }).toPass(REFRESHED);
      await page.reload();
      await expect(page.getByRole('button', { name: 'Reopen job' })).toBeVisible();
    });

    test('to publishing says that it may have worked, and the new form is public', async ({ page: applicant, newVisitor, faults }) => {
      const job = await createJob(await createCompany());
      await fillCache(applicant, faults, job);

      const { page, address } = await newVisitor(job.company.owner);
      await page.goto(`${jobPage(job)}/form`);
      const cv = page.getByRole('group', { name: 'CV' }).getByRole('button', { name: 'Required' });
      await cv.click();
      const lost = await faults.dropReply({ visitor: address, path: /\/publish$/ });
      await page.getByRole('button', { name: 'Publish', exact: true }).click();
      await page.getByRole('alertdialog', { name: 'Publish this form?' }).getByRole('button', { name: 'Publish' }).click();
      await expect(toast(page, 'Couldn’t publish the form')).toContainText(MAY_HAVE_WORKED);
      await expect(page.getByText('Draft has unpublished changes')).toBeVisible();
      await expect(cv).toHaveAttribute('aria-pressed', 'true');
      expect(await lost.requests()).toEqual([`POST ${job.path}/form/publish`]);

      await expect(async () => {
        await openApplyForm(applicant, job);
        await expect(shown(applicant, 'Upload your CV')).toBeVisible({ timeout: 500 });
      }).toPass(REFRESHED);
      await page.reload();
      await expect(page.getByText('Published version 2')).toBeVisible();
    });

    test('to saving Job details says that it may have worked, and the new ones are public', async ({ page: applicant, newVisitor, faults }) => {
      const job = await createJob(await createCompany());
      await fillCache(applicant, faults, job);

      const { page, address } = await newVisitor(job.company.owner);
      await page.goto(jobPage(job));
      const title = page.getByRole('textbox', { name: 'Job title' });
      const description = page.getByRole('textbox', { name: 'Description' });
      await title.fill('Night shift engineer');
      await description.fill('You keep the site running at night.');
      const lost = await faults.dropReply({ visitor: address, method: 'PATCH' });
      await page.getByRole('button', { name: 'Save changes' }).click();
      await expect(toast(page, "Couldn't save the job")).toContainText(MAY_HAVE_WORKED);
      await expect(title).toHaveValue('Night shift engineer');
      await expect(description).toHaveValue('You keep the site running at night.');
      expect(await lost.requests()).toEqual([`PATCH ${job.path}`]);

      await expect(async () => {
        await applicant.goto(companyPage(job.company));
        await expect(applicant.getByRole('link', { name: 'Night shift engineer' })).toBeVisible({ timeout: 500 });
        await applicant.goto(applyPage(job));
        await expect(shown(applicant, 'Night shift engineer')).toBeVisible({ timeout: 500 });
        await expect(shown(applicant, 'You keep the site running at night.')).toBeVisible({ timeout: 500 });
      }).toPass(REFRESHED);
      await page.reload();
      await expect(title).toHaveValue('Night shift engineer');
    });

    test('to saving Company settings says that it may have worked, and the new ones are public', async ({ page: applicant, newVisitor, faults }) => {
      const job = await createJob(await createCompany());
      const { company } = job;
      const renamed = `${company.name} Renamed`;
      await fillCache(applicant, faults, job);

      const { page, address } = await newVisitor(company.owner);
      await page.goto(`/dashboard/${company.slug}/settings`);
      const name = page.getByRole('textbox', { name: 'Company name' });
      await name.fill(renamed);
      await page.getByRole('button', { name: 'Brand color' }).click();
      await page.getByRole('textbox', { name: 'Hex color' }).fill('#0a7d32');
      await page.keyboard.press('Escape');
      const lost = await faults.dropReply({ visitor: address, method: 'PATCH' });
      await page.getByRole('button', { name: 'Save changes' }).click();
      await expect(alert(page, MAY_HAVE_WORKED)).toBeVisible();
      await expect(name).toHaveValue(renamed);
      expect(await lost.requests()).toEqual([`PATCH ${company.path}`]);

      await expect(async () => {
        for (const address of [companyPage(company), applyPage(job)]) {
          await applicant.goto(address);
          await expect(shown(applicant, renamed)).toBeVisible({ timeout: 500 });
          await expect(coloredFrame(applicant)).toHaveCSS('background-color', 'rgb(10, 125, 50)', { timeout: 500 });
        }
      }).toPass(REFRESHED);
      await page.reload();
      await expect(name).toHaveValue(renamed);
    });

    test('to uploading a logo says that it may have worked, and the logo is public', async ({ page: applicant, newVisitor, faults }) => {
      const job = await createJob(await createCompany());
      const { company } = job;
      await fillCache(applicant, faults, job);

      const { page, address } = await newVisitor(company.owner);
      await page.goto(`/dashboard/${company.slug}/settings`);
      const choosing = page.waitForEvent('filechooser');
      await page.getByRole('button', { name: 'Upload image' }).click();
      await (await choosing).setFiles(LOGO);
      const save = page.getByRole('button', { name: 'Save changes' });
      const lost = await faults.dropReply({ visitor: address, method: 'PUT' });
      await save.click();
      await expect(alert(page, MAY_HAVE_WORKED)).toBeVisible();
      await expect(save, 'the picked file is kept').toBeEnabled();
      expect(await lost.requests()).toEqual([`PUT ${company.path}/logo`]);

      await expect(async () => {
        for (const address of [companyPage(company), applyPage(job)]) {
          await applicant.goto(address);
          await expect(logo(applicant)).toHaveCount(1, { timeout: 500 });
        }
      }).toPass(REFRESHED);
    });
  });

  for (const how of ['answered with a 500', 'refused'] as const) {
    test(`the apply page opens without its color when that request is ${how}`, async ({ page, faults }) => {
      const acme = await createCompany();
      await acme.owner.api.ok('PATCH', acme.path, { brandColor: '#0a7d32' });
      const job = await createJob(acme);
      const frame = coloredFrame(page);

      const branding = { company: acme.slug, path: /^\/public\/[^/]+\/branding$/ };
      const down = await (how === 'refused' ? faults.refuse(branding) : faults.answer(branding, 500));
      await page.goto(applyPage(job));
      await expect(shown(page, job.title)).toBeVisible();
      await expect(frame).not.toHaveCSS('background-color', 'rgb(10, 125, 50)');
      await page.getByRole('button', { name: 'Apply now' }).click();
      await expect(page.getByRole('textbox', { name: "What's your full name?" })).toBeVisible();
      expect(await down.requests()).toEqual([`GET /public/${acme.slug}/branding`]);

      await down.remove();
      await page.reload();
      await expect(frame).toHaveCSS('background-color', 'rgb(10, 125, 50)');
    });
  }

  test('two quick Moves of one card both succeed while every call is slow', async ({ newVisitor, faults }) => {
    const job = await createJob(await createCompany());
    const application = await apply(job, { name: 'Mona Ali' });
    const { page, address } = await newVisitor(job.company.owner);
    await page.goto(`${jobPage(job)}/candidates?view=board`);
    const stage = (name: string) => page.getByRole('region', { name, exact: true });
    const card = { name: 'Mona Ali', exact: true };
    const moveTo = async (name: string) => {
      await page.getByRole('combobox', { name: 'Move Mona Ali to stage' }).click();
      await page.getByRole('option', { name, exact: true }).click();
      await expect(stage(name).getByRole('link', card)).toBeVisible();
    };
    const announcement = page.getByRole('status').filter({ hasText: 'Mona Ali' });

    await expect(stage('Applied').getByRole('link', card)).toBeVisible();
    const moves = await faults.watch({ visitor: address, path: /\/move$/ });
    await faults.delay({ visitor: address }, 2_000);
    await moveTo('Screening');
    await moveTo('Interview');
    expect(await announcement.count(), 'the first Move had not finished yet').toBe(0);

    await expect(announcement).toHaveText('Moved Mona Ali to Interview.', { timeout: 15_000 });
    await expect(page.getByRole('dialog', { name: "Couldn't move the candidate" })).toHaveCount(0);
    await expect(stage('Interview').getByRole('link', card)).toBeVisible();
    expect(await moves.requests()).toEqual(Array(2).fill(`POST ${job.path}/applications/${application.id}/move`));

    await faults.removeAll();
    await page.goto(`${jobPage(job)}/candidates/${application.id}`);
    await expect(page.getByText('Moved from Applied to Screening')).toBeVisible();
    await expect(page.getByText('Moved from Screening to Interview')).toBeVisible();
  });

  test.describe('API requests', () => {
    test('opening a Candidate from the list costs two', async ({ newVisitor, faults }) => {
      const job = await createJob(await createCompany());
      const application = await apply(job, { name: 'Mona Ali' });
      const { page, address } = await newVisitor(job.company.owner);
      const loading = await faults.watch({ visitor: address });
      await page.goto(`${jobPage(job)}/candidates`);
      const link = page.getByRole('link', { name: 'Mona Ali', exact: true });
      await expect(link).toBeVisible();
      await loading.settled();

      const opening = await faults.watch({ visitor: address });
      await link.click();
      await expect(page.getByRole('dialog', { name: 'Mona Ali' }).getByRole('textbox', { name: 'Add a note' })).toBeVisible();
      const path = `${job.path}/applications/${application.id}`;
      expect((await opening.settled()).sort()).toEqual([`GET ${path}`, `POST ${path}/seen`]);
    });

    test('a review over the overview never reads the whole overview again', async ({ newVisitor, faults }) => {
      const acme = await createCompany();
      const job = await createJob(acme);
      const people = await applyInOrder(job, Array.from({ length: 12 }, (_, index) => `Person ${index + 1}`));
      const pathOf = (number: number) => `${job.path}/applications/${people[number - 1]!.id}`;
      const lists = `GET ${acme.path}/overview/applications`;
      const nextRow = `GET ${acme.path}/overview/new-applications`;
      const { page, address } = await newVisitor(acme.owner);
      const loading = await faults.watch({ visitor: address });
      await page.goto(`/dashboard/${acme.slug}`);
      const link = page.getByRole('link', { name: 'Person 12', exact: true });
      await expect(link).toBeVisible();
      await loading.settled();

      /** The calls that something on screen makes, in any order. */
      const callsOf = async (act: () => Promise<unknown>) => {
        const calls = await faults.watch({ visitor: address });
        await act();
        return (await calls.settled()).sort();
      };
      const sheetOf = (number: number) => page.getByRole('dialog', { name: `Person ${number}` });
      const ready = (number: number) => expect(sheetOf(number).getByRole('textbox', { name: 'Add a note' })).toBeVisible();

      expect(await callsOf(async () => {
        await link.click();
        await ready(12);
      }), 'opening someone').toEqual([`GET ${pathOf(12)}`, nextRow, `POST ${pathOf(12)}/seen`].sort());

      expect(await callsOf(async () => {
        await sheetOf(12).getByRole('button', { name: 'Next' }).click();
        await ready(11);
      }), 'going to the next person').toEqual([`GET ${pathOf(11)}`, nextRow, `POST ${pathOf(11)}/seen`].sort());

      expect(await callsOf(async () => {
        await sheetOf(11).getByRole('button', { name: 'Previous' }).click();
        await ready(12);
      }), 'going back to someone').toEqual([`GET ${pathOf(12)}`]);

      expect(await callsOf(async () => {
        await sheetOf(12).getByRole('textbox', { name: 'Add a note' }).fill('Looks good');
        await sheetOf(12).getByRole('button', { name: 'Add note' }).click();
        await expect(sheetOf(12).getByRole('listitem').filter({ hasText: 'Looks good' })).not.toContainText('Sending');
      }), 'saving a note').toEqual([`GET ${pathOf(12)}`, `POST ${pathOf(12)}/notes`]);

      expect(await callsOf(async () => {
        await sheetOf(12).getByRole('combobox', { name: 'Move to stage' }).click();
        await page.getByRole('option', { name: 'Screening', exact: true }).click();
        await expect(sheetOf(12).getByText('Moved from Applied to Screening')).toBeVisible();
      }), 'a Move').toEqual([`GET ${pathOf(12)}`, `POST ${pathOf(12)}/move`]);

      expect(await callsOf(async () => {
        await sheetOf(12).getByRole('group', { name: /^Overall/ }).getByRole('button', { name: '4', exact: true }).click();
        await sheetOf(12).getByRole('button', { name: 'Save rating' }).click();
        await expect(sheetOf(12).getByText('rated 4 out of 5')).toBeVisible();
      }), 'a Rating').toEqual([`GET ${pathOf(12)}`, `PUT ${pathOf(12)}/rating`]);

      expect(await callsOf(async () => {
        await page.goBack();
        await expect(page.getByRole('dialog')).toHaveCount(0);
      }), 'closing the sheet').toEqual([lists]);

      await page.getByRole('link', { name: 'Members' }).click();
      await expect(page.getByRole('heading', { name: 'Members', level: 1 })).toBeVisible();
      expect(await callsOf(async () => {
        await page.goBack();
        await expect(page.getByRole('link', { name: 'Person 10', exact: true })).toBeVisible();
      }), 'coming back from another page').toEqual([lists]);

      expect(await callsOf(async () => {
        await page.getByRole('button', { name: 'Mark all as seen' }).click();
        await expect(page.getByText('No new applications.')).toBeVisible();
      }), 'marking everyone as seen').toEqual([lists, `POST ${acme.path}/overview/seen-all`]);

      await apply(job, { name: 'Person 13' });
      await page.reload();
      await page.getByRole('link', { name: 'Person 13', exact: true }).click();
      await ready(13);
      expect(await callsOf(async () => {
        await sheetOf(13).getByRole('button', { name: 'Finish' }).click();
        await expect(page.getByRole('dialog', { name: "You're all caught up" })).toBeVisible();
      }), 'finishing a review').toEqual([`POST ${acme.path}/overview/finish-review`]);

      expect(await callsOf(async () => {
        await page.getByRole('dialog').getByRole('button', { name: 'Close' }).first().click();
        await expect(page.getByRole('dialog')).toHaveCount(0);
      }), 'closing it with the button').toEqual([lists]);
    });

    test('"Mark all as seen" that fails says so and keeps everyone listed', async ({ newVisitor, faults }) => {
      const acme = await createCompany();
      await applyInOrder(await createJob(acme), ['One', 'Two']);
      const { page, address } = await newVisitor(acme.owner);
      await page.goto(`/dashboard/${acme.slug}`);
      await expect(page.getByRole('link', { name: 'Two', exact: true })).toBeVisible();

      await faults.refuse({ visitor: address, path: /\/seen-all$/ });
      await page.getByRole('button', { name: 'Mark all as seen' }).click();
      await expect(toast(page, "Couldn't mark them as seen")).toBeVisible();
      await expect(page.getByRole('link', { name: 'One', exact: true })).toBeVisible();
      await expect(page.getByRole('link', { name: 'Two', exact: true })).toBeVisible();
    });
  });

  test('someone who could not be marked as seen, or whose page did not load, does not stop a review', async ({ newVisitor, faults }) => {
    const acme = await createCompany();
    const job = await createJob(acme);
    const [one] = await applyInOrder(job, ['One', 'Two']);
    const { page, address } = await newVisitor(acme.owner);
    const sheet = page.getByRole('dialog');
    await page.goto(`/dashboard/${acme.slug}`);

    const seen = await faults.refuse({ visitor: address, method: 'POST', path: /\/seen$/ });
    await page.getByRole('link', { name: 'Two', exact: true }).click();
    await expect(sheet.getByRole('heading', { name: 'Two' })).toBeVisible();
    expect(await seen.settled()).toHaveLength(1);
    await seen.remove();

    const load = await faults.refuse({ visitor: address, method: 'GET', path: new RegExp(`/applications/${one!.id}$`) });
    await sheet.getByRole('button', { name: 'Next' }).click();
    await expect(sheet.getByRole('heading', { name: "We couldn't load this candidate" })).toBeVisible();
    // They haven't been seen, so the review can't end here.
    await expect(sheet.getByRole('button', { name: 'Finish' })).toBeDisabled();
    await expect(sheet.getByRole('button', { name: 'Finish' })).toHaveAccessibleDescription("This candidate hasn't loaded yet.");
    await load.remove();
    await sheet.getByRole('button', { name: 'Try again' }).click();
    await expect(sheet.getByRole('heading', { name: 'One' })).toBeVisible();

    await sheet.getByRole('button', { name: 'Finish' }).click();
    await expect(sheet.getByRole('heading', { name: "You're all caught up" })).toBeVisible();
    const { newApplications } = await acme.owner.api.ok('GET', `${acme.path}/overview`);
    expect(newApplications.total, 'the one that failed was sent again').toBe(0);
  });

  test('Finish says when it could not check for new applications, and stays', async ({ newVisitor, faults }) => {
    const acme = await createCompany();
    await apply(await createJob(acme), { name: 'Mona Ali' });
    const { page, address } = await newVisitor(acme.owner);
    const sheet = page.getByRole('dialog', { name: 'Mona Ali' });
    await page.goto(`/dashboard/${acme.slug}`);
    await page.getByRole('link', { name: 'Mona Ali', exact: true }).click();

    const down = await faults.refuse({ visitor: address, path: /\/finish-review$/ });
    await sheet.getByRole('button', { name: 'Finish' }).click();
    await expect(toast(page, "Couldn't check for new applications")).toBeVisible();
    await expect(sheet).toBeVisible();
    await down.remove();
    await sheet.getByRole('button', { name: 'Finish' }).click();
    await expect(page.getByRole('heading', { name: "You're all caught up" })).toBeVisible();
  });

  test("one visitor's and one Company's faults leave everybody else alone", async ({ page, visitorAddress, newVisitor, faults }) => {
    const [acme, other] = await Promise.all([createCompany(), createCompany()]);
    const [job, otherJob] = await Promise.all([createJob(acme), createJob(other)]);
    const stranger = (await newVisitor()).page;
    const lost = await faults.dropReply({ visitor: visitorAddress });
    const down = await faults.refuse({ company: acme.slug, path: /^\/public\// });

    // At the same time, so that both use the web server's connections to the proxy.
    await Promise.all([signUp(page, newUser()), signUp(stranger, newUser())]);
    await expect(alert(page, `We couldn't create your account. ${CONNECTION}`)).toBeVisible();
    await expect(stranger.getByRole('heading', { name: 'Welcome, Salma!' })).toBeVisible();
    expect(await lost.settled()).toEqual(['POST /auth/sign-up']);

    await Promise.all([page.goto(applyPage(job)), stranger.goto(applyPage(otherJob))]);
    await expect(page.getByRole('heading', { name: "We couldn't load this page" })).toBeVisible();
    await expect(shown(stranger, otherJob.title)).toBeVisible();
    expect(await down.requests()).toContain(`GET /public/${acme.slug}/${job.slug}`);
  });
});
