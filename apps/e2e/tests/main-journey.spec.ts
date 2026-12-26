import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PDF_CV } from '../support/cvs.ts';
import { linkIn, waitForEmail } from '../support/mail.ts';
import { expect, newUser, signUp, test } from '../support/browser.ts';

test('a Company goes from sign-up to a hired Candidate', { tag: '@smoke' }, async ({ page, newVisitor }) => {
  const owner = newUser();
  const company = `Riverbank ${randomUUID().slice(0, 8)}`;
  const question = 'Why do you want this job?';
  const answer = 'I like building tools that people use every day.';
  const inFirstStage = page.getByRole('region', { name: 'Applied', exact: true }).getByRole('link', { name: PDF_CV.name, exact: true });
  let publicJobAddress = '';

  await test.step('sign up and confirm the email address', async () => {
    await signUp(page, owner);
    await expect(page.getByRole('heading', { name: 'Welcome, Salma!' })).toBeVisible();
    await page.goto(linkIn(await waitForEmail(owner.email, 'Confirm your email address')));
    await expect(page.getByText(`${owner.email} is verified. Thanks!`)).toBeVisible();
    await page.getByRole('link', { name: 'Continue to your dashboard' }).click();
  });

  await test.step('create a Company', async () => {
    await page.getByRole('radio', { name: "I'm setting up my company" }).click();
    await page.getByRole('textbox', { name: 'Company name' }).fill(company);
    await page.getByRole('button', { name: 'Create company' }).click();
    await expect(page.getByRole('heading', { name: company, level: 1 })).toBeVisible();
  });

  await test.step('create a Job with a form, publish it and open the Job', async () => {
    await page.getByRole('button', { name: 'New job' }).first().click();
    const dialog = page.getByRole('dialog', { name: 'New job' });
    await dialog.getByRole('textbox', { name: 'Job title' }).fill('Backend Developer');
    await dialog.getByRole('button', { name: 'Create job' }).click();
    await expect(page.getByRole('heading', { name: 'Backend Developer', level: 1 })).toBeVisible();

    await page.getByRole('tab', { name: 'Application form' }).click();
    await page.getByRole('group', { name: 'CV' }).getByRole('button', { name: 'Required' }).click();
    await page.getByRole('button', { name: 'Add question' }).click();
    await page.getByRole('menuitem', { name: 'Long text' }).click();
    await page.getByRole('textbox', { name: 'Question', exact: true }).fill(question);
    await expect(page.getByRole('switch', { name: 'Required' })).toBeChecked();
    await page.getByRole('button', { name: 'Publish', exact: true }).click();
    await page.getByRole('alertdialog', { name: 'Publish this form?' }).getByRole('button', { name: 'Publish' }).click();
    await expect(page.getByText('Published version 1')).toBeVisible();

    await page.getByRole('button', { name: 'Open job' }).click();
    await expect(page.getByText('Job opened')).toBeVisible();
    const [, companySlug, jobSlug] = /\/dashboard\/([^/]+)\/jobs\/([^/]+)/.exec(page.url())!;
    publicJobAddress = `/${companySlug}/${jobSlug}`;
  });

  await test.step('an Applicant with no session applies with a CV', async () => {
    const applicant = (await newVisitor()).page;
    const next = applicant.getByRole('button', { name: 'Next' });
    await applicant.goto(publicJobAddress);
    await applicant.getByRole('button', { name: 'Apply now' }).click();
    await applicant.getByLabel('Drag a file here, or browse').setInputFiles(PDF_CV.path);
    await expect(applicant.getByText('uploaded')).toBeVisible();
    await next.click();
    await applicant.getByRole('textbox', { name: "What's your full name?" }).fill(PDF_CV.name);
    await next.click();
    await applicant.getByRole('textbox', { name: "What's your email address?" }).fill(PDF_CV.email);
    await next.click();
    await applicant.getByRole('textbox', { name: "What's your phone number?" }).fill(PDF_CV.phone);
    await next.click();
    await applicant.getByRole('textbox', { name: question }).fill(answer);
    await applicant.getByRole('button', { name: 'Send application' }).click();
    await expect(applicant.getByText('Application sent')).toBeVisible();
  });

  await test.step('the Application is under New applications and in the first Stage of the board', async () => {
    await page.getByRole('link', { name: 'Overview', exact: true }).first().click();
    await expect(page.getByRole('heading', { name: 'New applications' })).toBeVisible();
    await expect(page.getByRole('link', { name: PDF_CV.name, exact: true })).toBeVisible();

    await page.goto(`/dashboard${publicJobAddress.replace(/^(\/[^/]+)/, '$1/jobs')}/candidates?view=board`);
    await expect(inFirstStage).toBeVisible();
  });

  const sheet = page.getByRole('dialog', { name: PDF_CV.name });

  await test.step("the Candidate's answer and CV are there, and the CV downloads", async () => {
    await inFirstStage.click();
    await expect(sheet.getByRole('definition').filter({ hasText: answer })).toBeVisible();
    await expect(sheet.getByText(PDF_CV.fileName)).toBeVisible();

    const downloading = page.waitForEvent('download');
    await sheet.getByRole('button', { name: `Download ${PDF_CV.fileName}` }).click();
    const download = await downloading;
    expect(download.suggestedFilename()).toBe(PDF_CV.fileName);
    expect(await readFile(await download.path())).toEqual(await readFile(PDF_CV.path));
  });

  await test.step('a Move to Hired stays after a reload', async () => {
    await sheet.getByRole('combobox', { name: 'Move to stage' }).click();
    await page.getByRole('option', { name: 'Hired' }).click();
    await expect(sheet.getByText('Hired (from Applied)')).toBeVisible();

    await page.reload();
    await expect(sheet.getByRole('combobox', { name: 'Move to stage' })).toContainText('Hired');
    await expect(sheet.getByText('Hired (from Applied)')).toBeVisible();
  });
});
