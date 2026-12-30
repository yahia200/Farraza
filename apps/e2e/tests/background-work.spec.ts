/** Match scores made during a submit, and Re-checks on the background queue. The embedder is the fake one. */
import type { Page } from '@playwright/test';
import { once } from 'node:events';
import { type AddressInfo, createServer } from 'node:net';
import { apiServer, startServer, type RunningServer } from '../setup/servers.ts';
import { apiEnv } from '../setup/settings.ts';
import { expect, test } from '../support/browser.ts';
import { apply, createCompany, createJob, requirement, saveRequirements, type Application, type Job } from '../support/data.ts';
import { startOutage } from '../support/embedder.ts';
import { jobPage } from '../support/pages.ts';

const POSTGRES = requirement('Has run PostgreSQL in production', 'postgresql');
const TERRAFORM = requirement('Has set up servers with Terraform', 'terraform');
const POSTGRES_CV = 'Backend developer. Has run PostgreSQL in production for five years at Riverbank Books, and built its ordering API with Node.js.';
const TERRAFORM_CV = 'Platform engineer. Has set up servers with Terraform for four years at Northfield Hosting, and looked after its deployments.';
/** All the browser reads from a scan. */
const SCANNED_CV = 'Page 1';

/** All tests that run at the same time share one queue, so a Re-check can wait for its turn. */
const QUEUED = { timeout: 20_000 };

const detail = (job: Job, application: Application) => job.company.owner.api.ok('GET', `${job.path}/applications/${application.id}`);
const recheckButton = (page: Page, due: number) => page.getByRole('button', { name: `Re-check ${due}`, exact: true });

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
  await expect(page.getByText('Re-check finished')).toBeVisible(QUEUED);
}

/** A port that nothing listens on. */
async function closedPort(): Promise<number> {
  const server = createServer().listen(0);
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;
  server.close();
  await once(server, 'close');
  return port;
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
    await expect(requirements.getByText(/^Topic match: (Strong|Related|Weak)$/)).toBeVisible();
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

    await saveRequirements(job, [TERRAFORM]);
    await page.getByRole('tab', { name: 'Settings' }).click();
    await recheck(page, 2);
    await expect(recheckButton(page, 0)).toBeDisabled();

    await page.getByRole('tab', { name: 'Candidates' }).click();
    await page.getByRole('tab', { name: 'Board' }).click();
    await expectOnlyMissing(mona, karim);
    for (const application of [mona, karim]) {
      const { embeddingMatch } = await detail(job, application);
      expect(embeddingMatch).toMatchObject({ state: { status: 'scored' }, requirements: [{ text: TERRAFORM.text }] });
    }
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

  test('an Application the embedder fails for is still submitted, says so, and is scored by a later Re-check', async ({ newVisitor }) => {
    const acme = await createCompany();
    const job = await createJob(acme, { cvMode: 'required', requirements: [POSTGRES] });
    const outage = await startOutage();
    const omar = await apply(job, { name: 'Omar Saleh', cvText: `${outage.word} ${POSTGRES_CV}` });
    const mona = await apply(job, { name: 'Mona Ali', cvText: POSTGRES_CV });
    await expectScored(job, mona);

    const { page } = await newVisitor(acme.owner);
    const afterSubmit = await openRequirements(page, job, omar);
    await expect(afterSubmit.getByText('Not scored: the scoring service failed.')).toBeVisible();
    await expect(afterSubmit.getByText('Keywords: Matched: postgresql')).toBeVisible();
    await expect(afterSubmit.getByText('Topic match:')).toHaveCount(0);

    // A Re-check during the outage tries it once more, and ends.
    await page.goto(`${jobPage(job)}/settings`);
    await recheck(page, 1);
    await expect((await openRequirements(page, job, omar)).getByText('Not scored: the scoring service failed.')).toBeVisible();

    await outage.end();
    await page.goto(`${jobPage(job)}/settings`);
    await recheck(page, 1);
    const afterRecheck = await openRequirements(page, job, omar);
    await expect(afterRecheck.getByText(/^Topic match: (Strong|Related|Weak)$/)).toBeVisible();
    await expect(afterRecheck.getByText('Not scored')).toHaveCount(0);
  });

  test('an API that cannot reach its queue ends with an error instead of starting', async () => {
    // Longer than startServer waits, so that it has always stopped the process before the test ends.
    test.setTimeout(90_000);
    const queueUrl = new URL(apiEnv.QUEUE_DATABASE_URL!);
    queueUrl.port = String(await closedPort());
    const api = apiServer({ PORT: String(await closedPort()), QUEUE_DATABASE_URL: queueUrl.href }, 'api-without-queue');

    let started: RunningServer | undefined;
    try {
      const starting = startServer(api).then((server) => (started = server));
      await expect(starting).rejects.toThrow(/ended with exit code 1\n[^]*Error: The API cannot start: the .+ did not connect \(ECONNREFUSED\)/);
    } finally {
      await started?.stop();
    }
  });
});
