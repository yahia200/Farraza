import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../support/browser.ts';
import { apply, createCompany, createJob } from '../support/data.ts';
import { jobPage } from '../support/pages.ts';

const button = (name: string) => (page: Page) => page.getByRole('button', { name, exact: true }).filter({ visible: true });
const select = (name: string) => (page: Page) => page.getByRole('combobox', { name, exact: true }).filter({ visible: true });

/** What the API refuses an interviewer (roles.spec.ts) is not offered to them either. */
test("an interviewer sees no control they can't use", { tag: '@roles' }, async ({ newVisitor }) => {
  const acme = await createCompany({ members: ['interviewer', 'recruiter'] });
  const [job, closed] = await Promise.all([createJob(acme), createJob(acme, { open: false })]);
  const application = await apply(job, { name: 'Mona Ali' });
  const [{ page: owner }, { page: interviewer }] = await Promise.all([newVisitor(acme.owner), newVisitor(acme.interviewer)]);

  const company = `/dashboard/${acme.slug}`;
  const at = jobPage(job);
  /** `ready` is drawn together with the controls, so once it is there, a missing control stays missing. */
  const pages: { address: string; ready: (page: Page) => Locator; controls: ((page: Page) => Locator)[] }[] = [
    { address: company, ready: (page) => page.getByRole('heading', { name: acme.name, level: 1 }), controls: [button('New job'), button('Brand it')] },
    { address: `${company}/jobs`, ready: (page) => page.getByRole('link', { name: job.title }), controls: [button('New job')] },
    { address: at, ready: (page) => page.getByRole('textbox', { name: 'Job title' }), controls: [button('Save changes'), button('Close job')] },
    { address: jobPage(closed), ready: (page) => page.getByRole('textbox', { name: 'Job title' }), controls: [button('Open job')] },
    { address: `${at}/form`, ready: (page) => page.getByText('Published version 1'), controls: [button('Save draft'), button('Publish'), button('Add question')] },
    {
      address: `${at}/settings`,
      ready: (page) => page.getByRole('heading', { name: 'Screening rules' }).or(page.getByText('Only admins and recruiters can change')),
      controls: [button('Add requirement'), button('Re-check 0')],
    },
    {
      address: `${at}/candidates?view=board`,
      ready: (page) => page.getByRole('link', { name: 'Mona Ali', exact: true }),
      controls: [select('Move Mona Ali to stage'), button('Choose questions to show')],
    },
    {
      address: `${at}/candidates/${application.id}`,
      ready: (page) => page.getByRole('dialog', { name: 'Mona Ali' }).getByRole('textbox', { name: 'Add a note' }),
      controls: [select('Move to stage')],
    },
    {
      address: `${company}/members`,
      ready: (page) => page.getByRole('cell', { name: acme.recruiter.email }),
      controls: [button('Add member'), button(`Actions for ${acme.recruiter.name}`)],
    },
    {
      address: `${company}/settings`,
      ready: (page) => page.getByRole('textbox', { name: 'Company name' }),
      controls: [button('Save changes'), button('Upload image'), button('Use a link')],
    },
  ];

  for (const { address, ready, controls } of pages) {
    await test.step(address, async () => {
      await Promise.all([owner.goto(address), interviewer.goto(address)]);
      // The owner first: a control that got another name must not pass as one that isn't there.
      for (const control of controls) await expect(control(owner)).toBeVisible();
      await expect(ready(interviewer)).toBeVisible();
      for (const control of controls) await expect(control(interviewer)).toHaveCount(0);
    });
  }

  await test.step('the fields of a Job and of the Company are read-only', async () => {
    await expect(interviewer.getByRole('textbox', { name: 'Company name' })).toBeDisabled();
    await expect(interviewer.getByRole('button', { name: 'Brand color' })).toBeDisabled();
    await interviewer.goto(at);
    await expect(interviewer.getByRole('textbox', { name: 'Job title' })).toBeDisabled();
    await expect(interviewer.getByRole('textbox', { name: 'Description' })).toBeDisabled();
  });

  await test.step('of the Member actions, only leaving is there', async () => {
    await interviewer.goto(`${company}/members`);
    await interviewer.getByRole('button', { name: /^Actions for / }).click();
    await expect(interviewer.getByRole('menuitem')).toHaveText(['Leave']);
  });
});
