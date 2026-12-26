/** Two people on the same pages: an old screen must not undo what somebody else did since. */
import type { Page } from '@playwright/test';
import { LOGO_URL } from '../setup/settings.ts';
import { expect, test } from '../support/browser.ts';
import { apply, createCompany, createJob, type Company, type Job } from '../support/data.ts';
import { LOGO } from '../support/logo.ts';

const NAME = 'Mona Ali';

/** A toast is a dialog named by its title. */
const toast = (page: Page, title: string) => page.getByRole('dialog', { name: title });
const jobPage = ({ company, slug }: Job) => `/dashboard/${company.slug}/jobs/${slug}`;
const settingsPage = ({ slug }: Company) => `/dashboard/${slug}/settings`;

const cardIn = (page: Page, stage: string) =>
  page.getByRole('region', { name: stage, exact: true }).getByRole('link', { name: NAME, exact: true });

async function openBoard(page: Page, job: Job): Promise<void> {
  await page.goto(`${jobPage(job)}/candidates?view=board`);
  await expect(cardIn(page, 'Applied')).toBeVisible();
}

async function chooseStage(page: Page, control: string, stage: string): Promise<void> {
  await page.getByRole('combobox', { name: control }).click();
  await page.getByRole('option', { name: stage, exact: true }).click();
}

/** One person rejects the Candidate from the board, and the Move has landed. */
async function rejectOnBoard(page: Page): Promise<void> {
  await chooseStage(page, `Move ${NAME} to stage`, 'Rejected');
  await expect(page.getByRole('status').filter({ hasText: NAME })).toHaveText(`Moved ${NAME} to Rejected.`);
}

async function saveSettings(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(toast(page, 'Settings saved')).toBeVisible();
}

test.describe('stale screens', { tag: '@stale-screens' }, () => {
  test('a Move from an old board is refused, and the card shows where the other person put it', async ({ newVisitor }) => {
    const acme = await createCompany({ members: ['recruiter'] });
    const job = await createJob(acme);
    await apply(job, { name: NAME });
    const [{ page: first }, { page: second }] = await Promise.all([newVisitor(acme.owner), newVisitor(acme.recruiter)]);
    await Promise.all([openBoard(first, job), openBoard(second, job)]);

    await rejectOnBoard(first);
    await chooseStage(second, `Move ${NAME} to stage`, 'Interview');
    await expect(toast(second, "Couldn't move the candidate")).toContainText('Someone else just moved this candidate');
    await expect(cardIn(second, 'Rejected')).toBeVisible();
    await expect(cardIn(second, 'Interview')).toHaveCount(0);

    await second.reload();
    await expect(cardIn(second, 'Rejected')).toBeVisible();
  });

  test("a Move from an old Candidate's sheet is refused, and the sheet shows the new Stage", async ({ newVisitor }) => {
    const acme = await createCompany({ members: ['recruiter'] });
    const job = await createJob(acme);
    const application = await apply(job, { name: NAME });
    const [{ page: first }, { page: second }] = await Promise.all([newVisitor(acme.owner), newVisitor(acme.recruiter)]);
    const stage = second.getByRole('combobox', { name: 'Move to stage' });
    await openBoard(first, job);
    await second.goto(`${jobPage(job)}/candidates/${application.id}`);
    await expect(stage).toContainText('Applied');

    await rejectOnBoard(first);
    await chooseStage(second, 'Move to stage', 'Interview');
    await expect(toast(second, "Couldn't move the candidate")).toContainText('Someone else just moved this candidate');
    await expect(stage).toContainText('Rejected');

    await second.reload();
    await expect(stage).toContainText('Rejected');
    await expect(second.getByText('Rejected (from Applied)')).toBeVisible();
    await expect(second.getByText('Moved from Applied to Interview')).toHaveCount(0);
  });

  test('dragging a card to another Stage moves it', async ({ newVisitor }) => {
    const job = await createJob(await createCompany());
    await apply(job, { name: NAME });
    const { page } = await newVisitor(job.company.owner);
    await openBoard(page, job);

    await cardIn(page, 'Applied').dragTo(page.getByRole('region', { name: 'Interview', exact: true }));
    await expect(page.getByRole('status').filter({ hasText: NAME })).toHaveText(`Moved ${NAME} to Interview.`);
    await expect(cardIn(page, 'Interview')).toBeVisible();
    await expect(cardIn(page, 'Applied')).toHaveCount(0);

    await page.reload();
    await expect(cardIn(page, 'Interview')).toBeVisible();
  });

  test('two people who change different fields of a Job keep both changes', async ({ newVisitor }) => {
    const acme = await createCompany({ members: ['recruiter'] });
    const job = await createJob(acme);
    const [{ page: first }, { page: second }] = await Promise.all([newVisitor(acme.owner), newVisitor(acme.recruiter)]);
    const title = (page: Page) => page.getByRole('textbox', { name: 'Job title' });
    const description = (page: Page) => page.getByRole('textbox', { name: 'Description' });
    for (const page of [first, second]) {
      await page.goto(jobPage(job));
      await expect(title(page)).toHaveValue(job.title);
    }

    await title(first).fill('Night shift engineer');
    await first.getByRole('button', { name: 'Save changes' }).click();
    await expect(toast(first, 'Job saved')).toBeVisible();
    await expect(title(second), 'the second screen is old').toHaveValue(job.title);
    await description(second).fill('You keep the site running at night.');
    await second.getByRole('button', { name: 'Save changes' }).click();
    await expect(toast(second, 'Job saved')).toBeVisible();

    for (const page of [first, second]) {
      await page.reload();
      await expect(title(page)).toHaveValue('Night shift engineer');
      await expect(description(page)).toHaveValue('You keep the site running at night.');
    }
  });

  test('two people who change different fields of a Company keep both changes', async ({ newVisitor }) => {
    const acme = await createCompany({ members: ['admin'] });
    const [{ page: first }, { page: second }] = await Promise.all([newVisitor(acme.owner), newVisitor(acme.admin)]);
    const name = (page: Page) => page.getByRole('textbox', { name: 'Company name' });
    const color = (page: Page) => page.getByRole('button', { name: 'Brand color' });
    const renamed = `${acme.name} Renamed`;
    for (const page of [first, second]) {
      await page.goto(settingsPage(acme));
      await expect(name(page)).toHaveValue(acme.name);
    }

    await name(first).fill(renamed);
    await saveSettings(first);
    await expect(name(second), 'the second screen is old').toHaveValue(acme.name);
    await color(second).click();
    await second.getByRole('textbox', { name: 'Hex color' }).fill('#0a7d32');
    await second.keyboard.press('Escape');
    await saveSettings(second);

    for (const page of [first, second]) {
      await page.reload();
      await expect(name(page)).toHaveValue(renamed);
      await expect(color(page)).toContainText('#0a7d32');
    }
  });

  test('setting the color from an old overview leaves the new name alone', async ({ newVisitor }) => {
    const acme = await createCompany();
    const { page } = await newVisitor(acme.owner);
    const renamed = `${acme.name} Renamed`;
    await page.goto(`/dashboard/${acme.slug}`);
    await page.getByRole('button', { name: 'Brand it' }).click();
    await page.getByRole('textbox', { name: 'Brand color' }).fill('#0a7d32');
    await acme.owner.api.ok('PATCH', acme.path, { name: renamed });
    await expect(page.getByRole('heading', { name: acme.name, exact: true, level: 1 }), 'the screen is old').toBeVisible();
    await page.getByRole('button', { name: 'Save branding' }).click();
    await expect(page.getByText('Make it yours')).toHaveCount(0);

    await page.goto(settingsPage(acme));
    await expect(page.getByRole('textbox', { name: 'Company name' })).toHaveValue(renamed);
    await expect(page.getByRole('button', { name: 'Brand color' })).toContainText('#0a7d32');
  });

  test('saving Company settings leaves an uploaded logo alone, also one the screen does not know of', async ({ newVisitor }) => {
    const acme = await createCompany();
    const { page } = await newVisitor(acme.owner);
    const name = page.getByRole('textbox', { name: 'Company name' });
    // Only drawn once the image has loaded, and it has no name of its own (`alt=""`).
    const logo = page.getByRole('group', { name: 'Logo' }).locator(`img[src^="${LOGO_URL}/"]`);
    await page.goto(settingsPage(acme));
    await name.fill(`${acme.name} 2`);
    const form = new FormData();
    form.set('file', new Blob([LOGO.buffer], { type: LOGO.mimeType }), LOGO.name);
    await acme.owner.api.ok('PUT', `${acme.path}/logo`, form);
    await expect(logo, 'the screen is old').toHaveCount(0);
    await saveSettings(page);
    await page.reload();
    await expect(name).toHaveValue(`${acme.name} 2`);
    await expect(logo).toBeVisible();

    await name.fill(`${acme.name} 3`);
    await saveSettings(page);
    await page.reload();
    await expect(name).toHaveValue(`${acme.name} 3`);
    await expect(logo).toBeVisible();
  });
});
