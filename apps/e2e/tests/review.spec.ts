import type { Page } from '@playwright/test';
import { expect, test } from '../support/browser.ts';
import { addMember, apply, applyInOrder, createCompany, createJob, type Application, type Company, type Job } from '../support/data.ts';
import { jobPage } from '../support/pages.ts';

const overview = ({ slug }: Company) => `/dashboard/${slug}`;

/** The open sheet, whoever is in it. */
const sheet = (page: Page) => page.getByRole('dialog');
const row = (page: Page, name: string) => page.getByRole('link', { name, exact: true });
const press = (page: Page, name: 'Previous' | 'Next' | 'Finish') => sheet(page).getByRole('button', { name }).click();
const shows = (page: Page, title: string) => expect(sheet(page).getByRole('heading', { name: title, level: 2, exact: true })).toBeVisible();
const caughtUp = (page: Page) => shows(page, "You're all caught up");
const nothingNew = (page: Page) => expect(page.getByText('No new applications.')).toBeVisible();

async function open(page: Page, name: string): Promise<void> {
  await row(page, name).click();
  await shows(page, name);
}

const moveTo = (job: Job, { id }: Application, stage: string) =>
  job.company.owner.api.ok('POST', `${job.path}/applications/${id}/move`, { stageId: job.stages.find(({ name }) => name === stage)!.id });

/** Reviewing people in the sheet over the overview (.scratch/new-applications-feed/spec.md). */
test.describe('a review from the overview', { tag: '@lists' }, () => {
  test('goes on past the ten that are listed, until nobody is new', async ({ newVisitor }) => {
    const company = await createCompany();
    const job = await createJob(company);
    const names = Array.from({ length: 12 }, (_, index) => `Person ${index + 1}`);
    await applyInOrder(job, names);
    const [newest, ...others] = names.toReversed();
    const { page } = await newVisitor(company.owner);
    await page.goto(overview(company));
    await expect(row(page, 'Person 3')).toBeVisible();
    await expect(row(page, 'Person 2')).toHaveCount(0);

    await open(page, newest!);
    for (const name of others) {
      await press(page, 'Next');
      await shows(page, name);
    }
    await press(page, 'Finish');
    await caughtUp(page);
    await expect(sheet(page)).toContainText('You went through 12 applications.');
    await sheet(page).getByRole('button', { name: 'Close' }).first().click();
    await expect(sheet(page)).toHaveCount(0);
    await expect(page).toHaveURL(overview(company));
    await nothingNew(page);

    // The end of the review counts them all as seen, but no one who applies afterwards.
    await apply(job, { name: 'Next one' });
    await page.reload();
    await expect(row(page, 'Next one')).toBeVisible();
    await expect(page.getByRole('link', { name: /^Person / })).toHaveCount(0);
  });

  test('that starts in the middle ends only after the people before it', async ({ newVisitor }) => {
    const company = await createCompany();
    await applyInOrder(await createJob(company), ['One', 'Two', 'Three', 'Four']);
    const { page } = await newVisitor(company.owner);
    await page.goto(overview(company));

    await open(page, 'Two');
    await press(page, 'Next');
    await shows(page, 'One');
    await expect(sheet(page).getByRole('button', { name: 'Next' })).toBeDisabled();
    await expect(sheet(page).getByRole('button', { name: 'Next' })).toHaveAccessibleDescription("You haven't opened everyone before this one yet.");
    for (const name of ['Two', 'Three', 'Four']) {
      await press(page, 'Previous');
      await shows(page, name);
    }
    await expect(sheet(page).getByRole('button', { name: 'Previous' })).toBeDisabled();
    // Nobody is left, so the review can end here, at the first person.
    await press(page, 'Finish');
    await caughtUp(page);
  });

  test('shows someone who applied meanwhile before it ends', async ({ newVisitor }) => {
    const company = await createCompany();
    const job = await createJob(company);
    await applyInOrder(job, ['One', 'Two']);
    const { page } = await newVisitor(company.owner);
    await page.goto(overview(company));

    await open(page, 'Two');
    await press(page, 'Next');
    await shows(page, 'One');
    await apply(job, { name: 'Meanwhile' });
    await press(page, 'Finish');
    await shows(page, 'Meanwhile');
    await press(page, 'Finish');
    await caughtUp(page);
    await expect(sheet(page)).toContainText('You went through 3 applications.');
  });

  test('two Moves and a note show at once, and on the board by link and by Back', async ({ newVisitor }) => {
    const company = await createCompany();
    const job = await createJob(company);
    await apply(job, { name: 'Mona Ali' });
    const { page } = await newVisitor(company.owner);
    const column = (name: string) => page.getByRole('region', { name, exact: true });
    const board = `${jobPage(job)}/candidates?view=board`;
    // The browser now has a copy of the board from before the Moves.
    await page.goto(board);
    await expect(column('Applied').getByRole('link', { name: 'Mona Ali', exact: true })).toBeVisible();
    await page.getByRole('link', { name: 'Overview', exact: true }).first().click();
    await expect(page).toHaveURL(overview(company));

    await open(page, 'Mona Ali');
    for (const [from, to] of [['Applied', 'Screening'], ['Screening', 'Interview']] as const) {
      await sheet(page).getByRole('combobox', { name: 'Move to stage' }).click();
      await page.getByRole('option', { name: to, exact: true }).click();
      await expect(sheet(page).getByText(`Moved from ${from} to ${to}`)).toBeVisible();
      await expect(sheet(page).getByRole('combobox', { name: 'Move to stage' })).toContainText(to);
    }
    await sheet(page).getByRole('textbox', { name: 'Add a note' }).fill('Call on Sunday');
    await sheet(page).getByRole('button', { name: 'Add note' }).click();
    const note = sheet(page).getByRole('listitem').filter({ hasText: 'Call on Sunday' });
    await expect(note).toBeVisible();
    await expect(note).not.toContainText('Sending');

    await sheet(page).getByRole('link', { name: job.title }).click();
    await expect(page).toHaveURL(`${jobPage(job)}/candidates`);
    await expect(sheet(page)).toHaveCount(0);
    await expect(page.getByRole('row').filter({ has: row(page, 'Mona Ali') })).toContainText('Interview');

    await page.goBack();
    await shows(page, 'Mona Ali');
    await page.goBack();
    await expect(sheet(page)).toHaveCount(0);
    await page.goBack();
    await expect(page).toHaveURL(board);
    await expect(column('Interview').getByRole('link', { name: 'Mona Ali', exact: true })).toBeVisible();

  });

  test('asks before a half-written note is lost, and never gives it to the next person', async ({ newVisitor }) => {
    const company = await createCompany();
    await applyInOrder(await createJob(company), ['One', 'Two']);
    const { page } = await newVisitor(company.owner);
    const note = sheet(page).getByRole('textbox', { name: 'Add a note' });
    const question = page.getByRole('alertdialog', { name: 'Leave without saving?' });
    await page.goto(overview(company));

    await open(page, 'Two');
    await note.fill('Half of a');
    await press(page, 'Next');
    await expect(question).toContainText("Your note isn't saved yet.");
    await question.getByRole('button', { name: 'Stay' }).click();
    await expect(question).toHaveCount(0);
    await shows(page, 'Two');
    await expect(note).toHaveValue('Half of a');

    await page.keyboard.press('Escape');
    await expect(question).toBeVisible();
    await question.getByRole('button', { name: 'Stay' }).click();
    await expect(question).toHaveCount(0);

    await press(page, 'Next');
    await question.getByRole('button', { name: 'Discard' }).click();
    await shows(page, 'One');
    await expect(note).toHaveValue('');
    // Nothing is unsaved here, so nothing is asked.
    await press(page, 'Previous');
    await shows(page, 'Two');
    await expect(note).toHaveValue('');
  });

  test('keeps the person open on a reload, and Back closes the sheet', async ({ newVisitor }) => {
    const company = await createCompany();
    await applyInOrder(await createJob(company), ['One', 'Two', 'Three']);
    const { page } = await newVisitor(company.owner);
    await page.goto(overview(company));

    await open(page, 'Three');
    await press(page, 'Next');
    await shows(page, 'Two');
    await page.reload();
    await shows(page, 'Two');
    // Both were seen, so only One is left to go to.
    await press(page, 'Next');
    await shows(page, 'One');
    await page.goBack();
    await expect(sheet(page)).toHaveCount(0);
    await expect(page).toHaveURL(overview(company));
    await nothingNew(page);
  });

  test("shows a colleague's change after going to another page and back", async ({ newVisitor }) => {
    const company = await createCompany();
    const job = await createJob(company);
    await applyInOrder(job, ['One', 'Two']);
    const { page } = await newVisitor(company.owner);
    await page.goto(overview(company));
    await expect(row(page, 'Two')).toBeVisible();

    await page.getByRole('link', { name: 'Members', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Members', level: 1 })).toBeVisible();
    await apply(job, { name: 'Three' });
    await page.goBack();
    await expect(row(page, 'Three')).toBeVisible();
    await open(page, 'Three');
    await press(page, 'Next');
    await shows(page, 'Two');
  });

  test('of an interviewer stays with those who wait for a Rating after a reload, and after another page', async ({ newVisitor }) => {
    const company = await createCompany();
    const job = await createJob(company);
    const people = await applyInOrder(job, ['One', 'Two', 'Three']);
    const interviewer = await addMember(company, 'interviewer');
    for (const person of people) await moveTo(job, person, 'Interview');
    await interviewer.api.ok('PUT', `${job.path}/applications/${people[0]!.id}/rating`, { overall: 3 });
    const { page } = await newVisitor(interviewer);
    await page.goto(overview(company));

    await open(page, 'Two');
    await interviewer.api.ok('PUT', `${job.path}/applications/${people[1]!.id}/rating`, { overall: 3 });
    await page.reload();
    await shows(page, 'Two');
    await press(page, 'Next');
    await shows(page, 'Three');
    await press(page, 'Previous');
    await shows(page, 'Two');

    await sheet(page).getByRole('link', { name: job.title }).click();
    await expect(page).toHaveURL(`${jobPage(job)}/candidates`);
    await page.goBack();
    await shows(page, 'Two');
    await press(page, 'Next');
    await shows(page, 'Three');
    await expect(sheet(page).getByRole('button', { name: 'Next' })).toBeDisabled();
  });

  test('of an interviewer ends once everyone who waits for a Rating has one', async ({ newVisitor }) => {
    const company = await createCompany();
    const job = await createJob(company);
    const [one, two] = await applyInOrder(job, ['One', 'Two']);
    // They join later, so nobody is New to them.
    const interviewer = await addMember(company, 'interviewer');
    await moveTo(job, one!, 'Interview');
    await moveTo(job, two!, 'Interview');
    const { page } = await newVisitor(interviewer);
    const rate = async (score: string) => {
      await sheet(page).getByRole('group', { name: /^Overall/ }).getByRole('button', { name: score, exact: true }).click();
      await sheet(page).getByRole('button', { name: 'Save rating' }).click();
      await expect(sheet(page).getByRole('status').filter({ hasText: 'Rating saved.' })).toBeAttached();
    };
    await page.goto(overview(company));
    await expect(page.getByRole('heading', { name: 'Waiting for your rating' })).toBeVisible();

    await open(page, 'One');
    await expect(sheet(page).getByRole('combobox', { name: 'Move to stage' })).toHaveCount(0);
    await press(page, 'Next');
    await shows(page, 'Two');
    await rate('4');
    await expect(sheet(page).getByRole('button', { name: 'Next' })).toBeDisabled();
    await press(page, 'Previous');
    await shows(page, 'One');
    await rate('2');
    await press(page, 'Finish');
    await caughtUp(page);
    await sheet(page).getByRole('button', { name: 'Close' }).first().click();
    await expect(sheet(page)).toHaveCount(0);
    await nothingNew(page);
    await expect(page.getByRole('heading', { name: 'Waiting for your rating' })).toHaveCount(0);
  });
});
