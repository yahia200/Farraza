import type { Page } from '@playwright/test';
import { expect, test } from '../support/browser.ts';
import { apply, createCompany, createJob, question } from '../support/data.ts';
import { jobPage } from '../support/pages.ts';

/** Every Candidate on screen, in the table or on the board. Only their links have an address that ends in an id. */
const names = (page: Page) =>
  page
    .getByRole('main')
    .getByRole('link')
    .and(page.locator('a[href*="/candidates/"]'))
    .allInnerTexts()
    .then((texts) => texts.map((text) => text.split('\n')[0]!.trim()).sort());
const showsOnly = (page: Page, expected: string[]) => expect.poll(() => names(page)).toEqual(expected.toSorted());

/** The filters of the Candidates toolbar (.scratch/candidate-filters/spec.md). */
test('filters stay on through a Candidate, the other view and a reload, and the search only until then', { tag: '@lists' }, async ({ newVisitor }) => {
  const permit = question('yes_no', 'Work permit');
  const job = await createJob(await createCompany(), { questions: [permit] });
  const { api } = job.company.owner;
  await api.ok('PUT', `${job.path}/highlighted-questions`, { keys: [permit.key] });
  await apply(job, { name: 'Mona Ali', answers: { [permit.key]: true } });
  const omar = await apply(job, { name: 'Omar Said', answers: { [permit.key]: true } });
  await apply(job, { name: 'Lea Roy', answers: { [permit.key]: false } });
  await apply(job, { name: 'Sara Hassan' });
  const screening = job.stages.find(({ name }) => name === 'Screening')!;
  await api.ok('POST', `${job.path}/applications/${omar.id}/move`, { stageId: screening.id });

  const { page } = await newVisitor(job.company.owner);
  await page.goto(`${jobPage(job)}/candidates`);
  await showsOnly(page, ['Mona Ali', 'Omar Said', 'Lea Roy', 'Sara Hassan']);

  await page.getByRole('button', { name: 'Filters' }).click();
  await page.getByRole('group', { name: 'Work permit' }).getByRole('checkbox', { name: 'Yes' }).click();
  await showsOnly(page, ['Mona Ali', 'Omar Said']);
  await page.getByRole('group', { name: 'Stage' }).getByRole('checkbox', { name: /^Screening/ }).click();
  await showsOnly(page, ['Omar Said']);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('status').filter({ hasText: '1 of 4 candidates' })).toBeAttached();

  await page.getByRole('link', { name: 'Omar Said', exact: true }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('heading', { name: 'Omar Said' })).toBeVisible();
  await sheet.getByRole('button', { name: 'Close' }).first().click();
  await expect(sheet).toHaveCount(0);
  await showsOnly(page, ['Omar Said']);

  // The board shows every Stage, so only the answer narrows it, and the chosen Stage is marked.
  const chosen = page.getByRole('region', { name: 'Screening', exact: true }).getByText('Chosen in the filters');
  await page.getByRole('tab', { name: 'Board' }).click();
  await expect(page.getByRole('region', { name: 'Applied', exact: true })).toBeVisible();
  await showsOnly(page, ['Mona Ali', 'Omar Said']);
  await expect(chosen).toBeAttached();

  await page.getByRole('searchbox', { name: 'Search by name or email' }).fill('mona');
  await showsOnly(page, ['Mona Ali']);
  expect(page.url()).not.toContain('mona');
  await page.reload();
  await showsOnly(page, ['Mona Ali', 'Omar Said']);
  await expect(chosen).toBeAttached();

  await page.getByRole('searchbox', { name: 'Search by name or email' }).fill('nobody');
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await showsOnly(page, ['Mona Ali', 'Omar Said', 'Lea Roy', 'Sara Hassan']);
  await expect(page).toHaveURL(`${jobPage(job)}/candidates?view=board`);
});
