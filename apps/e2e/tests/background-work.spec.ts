/** Requirement results, match scores and Match ranks on real Postgres: made during a submit, and by a Re-check. The embedder is the fake one. */
import type { Page } from '@playwright/test';
import { expect, test } from '../support/browser.ts';
import { apply, createCompany, createJob, requirement, saveRequirements, type Application, type Job } from '../support/data.ts';
import { startOutage } from '../support/embedder.ts';
import { jobPage } from '../support/pages.ts';
import { versionsWithVectors } from '../support/stored-vectors.ts';

const POSTGRES = requirement('Has run PostgreSQL in production', 'postgresql');
const TERRAFORM = requirement('Has set up servers with Terraform', 'terraform');
const POSTGRES_CV = 'Backend developer. Has run PostgreSQL in production for five years at Riverbank Books, and built its ordering API with Node.js.';
const TERRAFORM_CV = 'Platform engineer. Has set up servers with Terraform for four years at Northfield Hosting, and looked after its deployments.';
/** All the browser reads from a scan. */
const SCANNED_CV = 'Page 1';

const detail = (job: Job, application: Application) => job.company.owner.api.ok('GET', `${job.path}/applications/${application.id}`);
const recheckButton = (page: Page, due: number) => page.getByRole('button', { name: `Re-check ${due}`, exact: true });

const NOT_SCORED = { status: 'not_scored', reason: 'embedder_failed' };

/** No waiting: an Application is scored before its submit is answered. */
async function expectScored(job: Job, application: Application): Promise<void> {
  expect((await detail(job, application)).embeddingMatch.state).toEqual({ status: 'scored' });
}

/** Opens the Candidate's sheet anew and returns its Requirements. */
async function openRequirements(page: Page, job: Job, application: Application) {
  await page.goto(`${jobPage(job)}/candidates/${application.id}`);
  return page.getByRole('dialog', { name: application.name }).getByRole('region', { name: 'Requirements' });
}

/** On the Job's settings: starts the Re-check of `due` Applications and waits for its end. */
async function recheck(page: Page, due: number): Promise<void> {
  await expect(recheckButton(page, due)).toBeEnabled();
  await recheckButton(page, due).click();
  await expect(page.getByText('Re-check finished')).toBeVisible();
}

test.describe('background work', { tag: '@background' }, () => {
  test('a submit has its Requirement result and its match score as soon as it is answered', async ({ newVisitor }) => {
    const acme = await createCompany();
    const job = await createJob(acme, { cvMode: 'required', requirements: [POSTGRES] });
    const mona = await apply(job, { name: 'Mona Ali', cvText: POSTGRES_CV });

    expect((await detail(job, mona)).requirementCheck).toMatchObject({ results: [{ text: POSTGRES.text, matched: true }] });
    await expectScored(job, mona);

    const { page } = await newVisitor(acme.owner);
    const requirements = await openRequirements(page, job, mona);
    await expect(requirements.getByText('Keywords: Matched: postgresql')).toBeVisible();
  });

  test('a change of the Requirements removes the stored vectors of the older version', async () => {
    const job = await createJob(await createCompany(), { cvMode: 'required', requirements: [POSTGRES] });
    await apply(job, { cvText: POSTGRES_CV });
    expect(versionsWithVectors(job), 'the first scoring stored them').toEqual([1]);

    await saveRequirements(job, [TERRAFORM]);
    expect(versionsWithVectors(job)).toEqual([]);
    await expectScored(job, await apply(job, { cvText: TERRAFORM_CV }));
    expect(versionsWithVectors(job)).toEqual([2]);

    await saveRequirements(job, []);
    expect(versionsWithVectors(job), 'also when the new list is empty').toEqual([]);
  });

  test('after a change of the Requirements, a Re-check updates the board without a reload', async ({ newVisitor }) => {
    const acme = await createCompany({ members: ['recruiter'] });
    const job = await createJob(acme, { cvMode: 'required', requirements: [POSTGRES] });
    const mona = await apply(job, { name: 'Mona Ali', cvText: POSTGRES_CV });
    const karim = await apply(job, { name: 'Karim Nabil', cvText: TERRAFORM_CV });
    await expectScored(job, mona);
    await expectScored(job, karim);

    const { page } = await newVisitor(acme.recruiter);
    const card = ({ name }: Application) => page.getByRole('region', { name: 'Applied', exact: true }).getByRole('listitem').filter({ hasText: name });
    const expectOnlyMissing = async (missing: Application, other: Application) => {
      await expect(card(missing).getByText('Missing must-have')).toBeVisible();
      await expect(card(other)).toBeVisible();
      await expect(card(other).getByText('Missing must-have')).toHaveCount(0);
    };
    await page.goto(`${jobPage(job)}/candidates?view=board`);
    await expectOnlyMissing(karim, mona);
    await expect(card(karim).getByRole('button', { name: `Missing must-have: ${POSTGRES.text}`, exact: true })).toBeVisible();

    await saveRequirements(job, [TERRAFORM]);
    await page.getByRole('tab', { name: 'Settings' }).click();
    await recheck(page, 2);
    await expect(recheckButton(page, 0)).toBeDisabled();

    await page.getByRole('tab', { name: 'Candidates' }).click();
    await page.getByRole('tab', { name: 'Board' }).click();
    await expectOnlyMissing(mona, karim);
    for (const application of [mona, karim]) {
      const { requirementCheck, embeddingMatch } = await detail(job, application);
      expect(requirementCheck).toMatchObject({ results: [{ text: TERRAFORM.text }] });
      expect(embeddingMatch, 'scored against the changed Requirements').toEqual({
        version: requirementCheck.version,
        state: { status: 'scored' },
      });
    }
  });

  test('the table ranks by must-haves, then nice-to-haves, and shows "–" for everyone from a change of the Requirements until a Re-check', async ({ newVisitor }) => {
    const acme = await createCompany();
    const kubernetes = 'Has worked with Kubernetes';
    const job = await createJob(acme, {
      cvMode: 'required',
      requirements: [POSTGRES, TERRAFORM, requirement(kubernetes, 'kubernetes', { tier: 'nice_to_have' })],
    });
    // In this order, so that neither the oldest nor the newest first is the order of the ranks.
    const omar = await apply(job, { name: 'Omar Saleh', cvText: POSTGRES_CV });
    const mona = await apply(job, { name: 'Mona Ali', cvText: `${POSTGRES_CV} ${TERRAFORM_CV}` });
    const hana = await apply(job, { name: 'Hana Samir', cvText: SCANNED_CV });
    const karim = await apply(job, { name: 'Karim Nabil', cvText: `${POSTGRES_CV} Moved it to Kubernetes.` });

    const { page } = await newVisitor(acme.owner);
    const row = ({ name }: Application) => page.getByRole('row').filter({ hasText: name });
    const header = page.getByRole('button', { name: 'Match rank', exact: true });
    const expectRank = (application: Application, rank: string, matched: string) =>
      expect(row(application).getByRole('button', { name: rank, exact: true })).toHaveAccessibleDescription(matched);
    const expectNotRanked = (application: Application, reason: string) =>
      expect(row(application).getByRole('button', { name: 'Not ranked', exact: true })).toHaveAccessibleDescription(reason);
    const expectOrder = (...applications: Application[]) => expect(page.getByRole('row')).toContainText(applications.map(({ name }) => name));

    await page.goto(`${jobPage(job)}/candidates`);
    await expectRank(mona, '1', '2/2 must-haves · 0/1 nice-to-haves');
    await expectRank(karim, '2', '1/2 must-haves · 1/1 nice-to-haves');
    await expectRank(omar, '3', '1/2 must-haves · 0/1 nice-to-haves');
    await expectNotRanked(hana, 'CV could not be read.');
    await expect(header).toHaveAccessibleDescription('A guide, not a verdict.');

    await expectOrder(karim, hana, mona, omar);
    await header.click();
    await expectOrder(mona, karim, omar, hana);
    await header.click();
    await expectOrder(omar, karim, mona, hana);

    await saveRequirements(job, [requirement(kubernetes, 'kubernetes'), requirement(TERRAFORM.text, 'terraform', { tier: 'nice_to_have' })]);
    await page.reload();
    for (const application of [omar, mona, karim]) {
      await expectNotRanked(application, 'Not checked against the current requirements. Run Re-check in Settings.');
    }
    await expectNotRanked(hana, 'CV could not be read.');
    await expect(header).toHaveAccessibleDescription('A guide, not a verdict. Requirements changed. Run Re-check in Settings.');

    await page.getByRole('tab', { name: 'Settings' }).click();
    await recheck(page, 3);
    await page.getByRole('tab', { name: 'Candidates' }).click();
    await expectRank(karim, '1', '1/1 must-haves · 0/1 nice-to-haves');
    await expectRank(mona, '2', '0/1 must-haves · 1/1 nice-to-haves');
    await expectRank(omar, '3', '0/1 must-haves · 0/1 nice-to-haves');
    await expectNotRanked(hana, 'CV could not be read.');
    await expect(header).toHaveAccessibleDescription('A guide, not a verdict.');
  });

  test('leaving the page during a Re-check still puts the results of its last batch on the board', async ({ newVisitor, faults }) => {
    const acme = await createCompany();
    const job = await createJob(acme, { cvMode: 'required', requirements: [POSTGRES] });
    const mona = await apply(job, { name: 'Mona Ali', cvText: POSTGRES_CV });
    await expectScored(job, mona);

    const { page, address } = await newVisitor(acme.owner);
    const card = page.getByRole('region', { name: 'Applied', exact: true }).getByRole('listitem').filter({ hasText: mona.name });
    await page.goto(`${jobPage(job)}/candidates?view=board`);
    await expect(card).toBeVisible();
    await expect(card.getByText('Missing must-have')).toHaveCount(0);

    await saveRequirements(job, [TERRAFORM]);
    await page.getByRole('tab', { name: 'Settings' }).click();
    await expect(recheckButton(page, 1)).toBeEnabled();
    // Long enough for the board to be on screen before the batch starts.
    const batches = await faults.delay({ visitor: address, method: 'POST', path: /\/recheck$/ }, 3_000);
    await recheckButton(page, 1).click();
    await expect(page.getByRole('button', { name: 'Re-checking… 0 / 1' })).toBeDisabled();
    await page.getByRole('tab', { name: 'Candidates' }).click();
    await page.getByRole('tab', { name: 'Board' }).click();
    await expect(card).toBeVisible();
    await expect(card.getByText('Missing must-have')).toBeVisible({ timeout: 10_000 });
    expect(await batches.settled()).toHaveLength(1);
  });

  test('a Re-check whose request fails stops with a message, and can be started again', async ({ newVisitor, faults }) => {
    const acme = await createCompany();
    const job = await createJob(acme, { cvMode: 'required', requirements: [POSTGRES] });
    const mona = await apply(job, { name: 'Mona Ali', cvText: POSTGRES_CV });
    await expectScored(job, mona);
    await saveRequirements(job, [TERRAFORM]);

    const { page, address } = await newVisitor(acme.owner);
    await page.goto(`${jobPage(job)}/settings`);
    await expect(recheckButton(page, 1)).toBeEnabled();
    // Every call, because reading the page again would now replace it with the error page.
    const down = await faults.refuse({ visitor: address });
    await recheckButton(page, 1).click();
    const checkAgain = page.getByRole('button', { name: 'Check again' });
    await expect(checkAgain).toBeVisible();
    const batches = (await down.settled()).filter((call) => call.startsWith('POST '));
    expect(batches, 'it did not try again by itself').toEqual([`POST ${job.path}/recheck`]);
    await expect(checkAgain).toBeVisible();

    await down.remove();
    await checkAgain.click();
    await recheck(page, 1);
    await expect(checkAgain).toHaveCount(0);
  });

  test('a CV that cannot be read is marked so and does not hold up a Re-check', async ({ newVisitor }) => {
    const acme = await createCompany();
    const job = await createJob(acme, { cvMode: 'required', requirements: [POSTGRES] });
    const hana = await apply(job, { name: 'Hana Samir', cvText: SCANNED_CV });
    const mona = await apply(job, { name: 'Mona Ali', cvText: POSTGRES_CV });
    await expectScored(job, mona);
    await saveRequirements(job, [TERRAFORM]);

    const { page } = await newVisitor(acme.owner);
    await page.goto(`${jobPage(job)}/settings`);
    await recheck(page, 1);
    await expect(recheckButton(page, 0)).toBeDisabled();

    await expect((await openRequirements(page, job, mona)).getByText('Keywords: Not matched')).toBeVisible();
    await expect((await openRequirements(page, job, hana)).getByText('CV could not be read.')).toBeVisible();
  });

  test('an Application the embedder fails for is still submitted, and is scored by a later Re-check', async ({ newVisitor }) => {
    const acme = await createCompany();
    const job = await createJob(acme, { cvMode: 'required', requirements: [POSTGRES] });
    const outage = await startOutage();
    const omar = await apply(job, { name: 'Omar Saleh', cvText: `${outage.word} ${POSTGRES_CV}` });
    const mona = await apply(job, { name: 'Mona Ali', cvText: POSTGRES_CV });
    await expectScored(job, mona);

    const { page } = await newVisitor(acme.owner);
    expect((await detail(job, omar)).embeddingMatch.state).toEqual(NOT_SCORED);
    await expect((await openRequirements(page, job, omar)).getByText('Keywords: Matched: postgresql')).toBeVisible();

    // A Re-check during the outage tries it once more, and ends.
    await page.goto(`${jobPage(job)}/settings`);
    await recheck(page, 1);
    expect((await detail(job, omar)).embeddingMatch.state).toEqual(NOT_SCORED);

    await outage.end();
    await page.goto(`${jobPage(job)}/settings`);
    await recheck(page, 1);
    await expectScored(job, omar);
  });
});
