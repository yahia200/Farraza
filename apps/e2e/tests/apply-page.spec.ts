/** The public apply page, from "Apply now" to what the recruiter sees. */
import { randomUUID } from 'node:crypto';
import type { Page } from '@playwright/test';
import { STORAGE } from '../setup/settings.ts';
import { expect, test } from '../support/browser.ts';
import { DOCX_CV, PDF_CV } from '../support/cvs.ts';
import { apply, createCompany, createJob, question, submission, type Job, type Question } from '../support/data.ts';
import { LOGO } from '../support/logo.ts';

type Applicant = Pick<ReturnType<typeof submission>, 'name' | 'email' | 'phone'>;

const newApplicant = (name = 'Hana Mansour'): Applicant => submission({ name });

/** The step on screen, by its question. The other steps are in the page too, hidden. */
const step = (page: Page, title: string) => page.getByRole('group', { name: title, exact: true });
const next = (page: Page) => page.getByRole('button', { name: 'Next', exact: true }).click();
const send = (page: Page) => page.getByRole('button', { name: 'Send application' }).click();
/** The public pages have no headings. */
const shown = (page: Page, text: string) => page.getByText(text, { exact: true }).filter({ visible: true });

async function openForm(page: Page, job: Job): Promise<void> {
  await page.goto(`/${job.company.slug}/${job.slug}`);
  await page.getByRole('button', { name: 'Apply now' }).click();
}

/** Fills in the three contact steps, and leaves the page on the last one. */
async function fillContact(page: Page, { name, email, phone }: Applicant): Promise<void> {
  await page.getByRole('textbox', { name: "What's your full name?" }).fill(name);
  await next(page);
  await page.getByRole('textbox', { name: "What's your email address?" }).fill(email);
  await next(page);
  await page.getByRole('textbox', { name: "What's your phone number?" }).fill(phone);
}

/** Puts a file in the step's file box, and waits until it is stored. */
async function upload(page: Page, title: string, file: string | { name: string; mimeType: string; buffer: Buffer }): Promise<void> {
  await step(page, title).getByLabel('or browse').setInputFiles(file);
  await expect(step(page, title).getByText('uploaded')).toBeVisible();
}

async function expectSent(page: Page, job: Job): Promise<void> {
  await expect(shown(page, 'Application sent')).toBeVisible();
  await expect(shown(page, `Thanks, ${job.company.name} received your application for ${job.title}. They'll contact you by email.`)).toBeVisible();
}

/** Opens the Candidate from the list, as a recruiter does. */
async function openCandidate(page: Page, job: Job, name: string) {
  await page.goto(`/dashboard/${job.company.slug}/jobs/${job.slug}/candidates`);
  await page.getByRole('link', { name, exact: true }).click();
  const sheet = page.getByRole('dialog', { name });
  await expect(sheet.getByRole('heading', { name: 'Answers' })).toBeVisible();
  return sheet;
}

async function pickFirstOfMarch2027(page: Page, title: string): Promise<void> {
  await page.getByRole('button', { name: `${title}: no date chosen` }).click();
  await page.getByRole('combobox', { name: 'Choose the Year' }).selectOption('2027');
  await page.getByRole('combobox', { name: 'Choose the Month' }).selectOption('Mar');
  await page.getByRole('button', { name: 'Monday, March 1st, 2027' }).click();
  await expect(page.getByRole('button', { name: `${title}: March 1, 2027` })).toBeVisible();
}

const certificate = () =>
  question('file', 'Certificate', { required: true, config: { kinds: ['document'], maxSizeMb: 5, maxDurationSeconds: null } });
const options = (...labels: string[]) => labels.map((label) => ({ id: randomUUID(), label }));

test.describe('apply page', { tag: '@apply' }, () => {
  test('an answer to every question type reaches the recruiter as it was given', async ({ page, newVisitor }) => {
    const acme = await createCompany({ members: ['recruiter'] });
    const applicant = newApplicant();
    const job = await createJob(acme, {
      questions: [
        question('short_text', 'City', { required: true }),
        question('long_text', 'Why this job?', { required: true }),
        question('single_select', 'Shift', { required: true, config: { options: options('Morning', 'Night') } }),
        question('multi_select', 'Languages', { required: true, config: { options: options('Arabic', 'French', 'English'), maxSelections: 2 } }),
        question('yes_no', 'Work permit', { required: true }),
        question('number', 'Years of experience', { required: true }),
        question('date', 'Start date', { required: true }),
        question('url', 'Portfolio', { required: true }),
        certificate(),
        question('repeating_group', 'Work experience', {
          required: true,
          config: {
            maxEntries: 3,
            fields: [
              question('short_text', 'Employer', { required: true }),
              question('single_select', 'Contract', { config: { options: options('Full time', 'Part time') } }),
              question('number', 'Months'),
            ],
          },
        }),
      ],
    });

    await openForm(page, job);
    await fillContact(page, applicant);
    await next(page);
    await page.getByRole('textbox', { name: 'City' }).fill('Cairo');
    await next(page);
    await page.getByRole('textbox', { name: 'Why this job?' }).fill('I like tools that people use.\nI live nearby.');
    await next(page);
    await page.getByRole('radio', { name: 'Night' }).check();
    await next(page);
    await page.getByRole('checkbox', { name: 'Arabic' }).check();
    await page.getByRole('checkbox', { name: 'English' }).check();
    await next(page);
    await page.getByRole('radio', { name: 'No', exact: true }).check();
    await next(page);
    await page.getByRole('spinbutton', { name: 'Years of experience' }).fill('0');
    await next(page);
    await pickFirstOfMarch2027(page, 'Start date');
    await next(page);
    await page.getByRole('textbox', { name: 'Portfolio' }).fill('https://example.com/hana');
    await next(page);
    await upload(page, 'Certificate', PDF_CV.path);
    await next(page);
    const first = page.getByRole('group', { name: 'Work experience 1' });
    await first.getByRole('textbox', { name: 'Employer' }).fill('Riverbank Books');
    await first.getByRole('radio', { name: 'Part time' }).click();
    await page.getByRole('button', { name: 'Add another' }).click();
    const second = page.getByRole('group', { name: 'Work experience 2' });
    await second.getByRole('textbox', { name: 'Employer' }).fill('Harbor Lights');
    await second.getByRole('spinbutton', { name: 'Months (optional)' }).fill('18');
    await send(page);
    await expectSent(page, job);

    const recruiter = (await newVisitor(acme.recruiter)).page;
    const sheet = await openCandidate(recruiter, job, applicant.name);
    await expect(sheet.getByRole('link', { name: applicant.email })).toBeVisible();
    await expect(sheet.getByRole('link', { name: applicant.phone })).toBeVisible();
    const answers = sheet.getByRole('region', { name: 'Answers' });
    // One row per Question: its text, then the answer.
    await expect(answers.locator('dl').first().locator('> div')).toHaveText(
      [
        'City Cairo',
        'Why this job? I like tools that people use. I live nearby.',
        'Shift Night',
        'Languages Arabic English',
        'Work permit No',
        'Years of experience 0',
        'Start date March 1, 2027',
        'Portfolio https://example.com/hana',
        /^Certificate\s+nadia-fahmy\.pdf\s+PDF · 1 KB$/,
        'Work experience Employer Riverbank Books Contract Part time Employer Harbor Lights Months 18',
      ],
      { useInnerText: true },
    );
    await expect(answers.getByRole('link', { name: 'https://example.com/hana' })).toHaveAttribute('href', 'https://example.com/hana');
    await expect(answers.getByRole('button', { name: `Download ${PDF_CV.fileName}` })).toBeVisible();
  });

  test.describe('required and limited answers', () => {
    test('a missing or wrong answer keeps the Applicant on its step, with a message', async ({ page }) => {
      const job = await createJob(await createCompany(), {
        questions: [
          question('short_text', 'City', { required: true, config: { maxLength: 10 } }),
          question('multi_select', 'Languages', { required: true, config: { options: options('Arabic', 'French', 'English'), maxSelections: 2 } }),
          question('number', 'Years of experience', { config: { min: 1, max: 40, integerOnly: true } }),
          question('url', 'Portfolio'),
          question('long_text', 'Why this job?', { required: true }),
        ],
      });
      const refused = async (title: string, message: string) => {
        await expect(step(page, title).getByRole('alert')).toHaveText(message);
        await expect(step(page, title)).toBeVisible();
      };

      await openForm(page, job);
      await next(page);
      await refused("What's your full name?", 'Enter your full name.');
      await fillContact(page, newApplicant());
      await next(page);

      await next(page);
      await refused('City', 'This question needs an answer.');
      const city = page.getByRole('textbox', { name: 'City' });
      await city.pressSequentially('Alexandria, Egypt');
      await expect(city).toHaveValue('Alexandria');
      await next(page);

      await next(page);
      await refused('Languages', 'Choose an answer to continue.');
      await page.getByRole('checkbox', { name: 'Arabic' }).check();
      await page.getByRole('checkbox', { name: 'French' }).check();
      await expect(page.getByRole('checkbox', { name: 'English' })).toBeDisabled();
      await next(page);

      const years = page.getByRole('spinbutton', { name: 'Years of experience (optional)' });
      await years.fill('41');
      await next(page);
      await refused('Years of experience (optional)', 'Enter a number of at most 40.');
      await years.fill('40');
      await next(page);

      const portfolio = page.getByRole('textbox', { name: 'Portfolio (optional)' });
      await portfolio.fill('example.com');
      await next(page);
      await refused('Portfolio (optional)', 'Enter a web address that starts with http:// or https://.');
      await portfolio.fill('https://example.com');
      await next(page);

      await send(page);
      await refused('Why this job?', 'This question needs an answer.');
      await page.getByRole('textbox', { name: 'Why this job?' }).fill('It is close to home.');
      await send(page);
      await expectSent(page, job);
    });

    test.describe('Send goes back to an earlier question when the form was published again meanwhile', () => {
      const city = question('short_text', 'City');
      const noticePeriod = question('short_text', 'Notice period');
      const publishAgain = async (job: Job, changedCity: Question, cvMode: Job['cvMode'] = 'off') => {
        const { api } = job.company.owner;
        await api.ok('PUT', `${job.path}/form`, { fields: [changedCity, noticePeriod], cvMode });
        await api.ok('POST', `${job.path}/form/publish`);
      };

      test('whose answer is now too long, with a message', async ({ page }) => {
        const job = await createJob(await createCompany(), { questions: [city, noticePeriod] });
        await openForm(page, job);
        await fillContact(page, newApplicant());
        await next(page);
        await page.getByRole('textbox', { name: 'City (optional)' }).fill('Alexandria');
        await next(page);
        await page.getByRole('textbox', { name: 'Notice period (optional)' }).fill('One month');

        await publishAgain(job, { ...city, config: { maxLength: 5 } });
        await send(page);
        await expect(step(page, 'City (optional)').getByRole('alert')).toHaveText('Keep your answer to 5 characters or fewer.');

        await page.getByRole('textbox', { name: 'City (optional)' }).fill('Cairo');
        await next(page);
        await expect(page.getByRole('textbox', { name: 'Notice period (optional)' })).toHaveValue('One month');
        await send(page);
        await expectSent(page, job);
      });

      test('that was skipped and is now required, with a message', async ({ page }) => {
        const job = await createJob(await createCompany(), { questions: [city, noticePeriod] });
        await openForm(page, job);
        await fillContact(page, newApplicant());
        await next(page);
        await page.getByRole('button', { name: 'Skip' }).click();
        await page.getByRole('textbox', { name: 'Notice period (optional)' }).fill('One month');

        await publishAgain(job, { ...city, required: true });
        await send(page);
        await expect(step(page, 'City').getByRole('alert')).toHaveText('This question needs an answer.');
        await expect(page.getByRole('button', { name: 'Skip' })).toHaveCount(0);

        await page.getByRole('textbox', { name: 'City' }).fill('Cairo');
        await next(page);
        await send(page);
        await expectSent(page, job);
      });

      test('for a CV that was skipped and is now required, with a message', async ({ page }) => {
        const job = await createJob(await createCompany(), { questions: [city, noticePeriod], cvMode: 'optional' });
        await openForm(page, job);
        await page.getByRole('button', { name: 'Skip' }).click();
        await fillContact(page, newApplicant());
        await next(page);
        await page.getByRole('textbox', { name: 'City (optional)' }).fill('Cairo');
        await next(page);
        await page.getByRole('textbox', { name: 'Notice period (optional)' }).fill('One month');

        await publishAgain(job, city, 'required');
        await send(page);
        await expect(page.getByRole('alert').filter({ hasText: 'Upload your CV to apply.' })).toBeVisible();
      });
    });
  });

  test.describe('CV autofill', () => {
    for (const [kind, cv] of [['PDF', PDF_CV], ['DOCX', DOCX_CV]] as const) {
      test(`a ${kind} fills in the name, email and phone`, async ({ page, newVisitor }) => {
        const acme = await createCompany({ members: ['recruiter'] });
        const job = await createJob(acme, { cvMode: 'required' });
        await openForm(page, job);
        await upload(page, 'Upload your CV', cv.path);
        await expect(page.getByRole('status').filter({ hasText: 'Filled from your CV' })).toBeVisible();
        await next(page);
        await expect(page.getByRole('textbox', { name: "What's your full name?" })).toHaveValue(cv.name);
        await next(page);
        await expect(page.getByRole('textbox', { name: "What's your email address?" })).toHaveValue(cv.email);
        await next(page);
        await expect(page.getByRole('textbox', { name: "What's your phone number?" })).toHaveValue(cv.phone);
        await send(page);
        await expectSent(page, job);

        const sheet = await openCandidate((await newVisitor(acme.recruiter)).page, job, cv.name);
        await expect(sheet.getByRole('link', { name: cv.email })).toBeVisible();
        await expect(sheet.getByRole('button', { name: `Download ${cv.fileName}` })).toBeVisible();
      });
    }

    test('an answer the Applicant typed is not replaced', async ({ page }) => {
      const job = await createJob(await createCompany(), { cvMode: 'optional' });
      await openForm(page, job);
      await page.getByRole('button', { name: 'Skip' }).click();
      const name = page.getByRole('textbox', { name: "What's your full name?" });
      await name.fill('Nadia F. Fahmy');
      await page.getByRole('button', { name: 'Previous' }).click();
      await upload(page, 'Upload your CV (optional)', PDF_CV.path);
      // The empty ones are filled in, so the CV was read.
      await expect(page.getByRole('status').filter({ hasText: 'Filled from your CV' })).toBeVisible();
      await next(page);
      await expect(name).toHaveValue('Nadia F. Fahmy');
      await next(page);
      await expect(page.getByRole('textbox', { name: "What's your email address?" })).toHaveValue(PDF_CV.email);
    });
  });

  test.describe('files', () => {
    test('a wrong type or a file that is too large is refused, and nothing is uploaded', async ({ page, visitorAddress, faults }) => {
      const job = await createJob(await createCompany(), { cvMode: 'required' });
      const uploads = await faults.watch({ visitor: visitorAddress, path: /\/uploads$/ });
      await openForm(page, job);
      const cv = step(page, 'Upload your CV');
      const fileBox = cv.getByLabel('or browse');

      await fileBox.setInputFiles({ ...LOGO, name: 'photo.png' });
      await expect(cv.getByText('Upload your CV as a PDF or DOCX file.')).toBeVisible();
      await fileBox.setInputFiles({ name: 'big.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(5 * 1024 * 1024 + 1, '%PDF-1.4\n') });
      await expect(cv.getByText('Your CV must be 5 MB or smaller.')).toBeVisible();
      await expect(cv.getByText('Upload your CV as a PDF or DOCX file.')).toHaveCount(0);
      await next(page);
      await expect(cv.getByRole('alert')).toHaveText('Upload your CV to continue.');
      expect(await uploads.settled()).toEqual([]);
    });

    test('another kind of file renamed to .pdf is refused at Send, and a real CV is then accepted', async ({ page }) => {
      const job = await createJob(await createCompany(), { cvMode: 'required' });
      await openForm(page, job);
      await upload(page, 'Upload your CV', { name: 'cv.pdf', mimeType: 'application/pdf', buffer: LOGO.buffer });
      await next(page);
      await fillContact(page, newApplicant());
      await send(page);
      const cv = step(page, 'Upload your CV');
      await expect(cv.getByRole('alert')).toHaveText("That file isn't really a PDF or DOCX. Upload your CV as a PDF or DOCX file.");
      await expect(cv.getByText('cv.pdf')).toHaveCount(0);

      await upload(page, 'Upload your CV', PDF_CV.path);
      for (let contactStep = 0; contactStep < 3; contactStep++) await next(page);
      await send(page);
      await expectSent(page, job);
    });

    test('two files dropped at once are refused, and the first file stays', async ({ page, newVisitor }) => {
      const acme = await createCompany({ members: ['recruiter'] });
      const job = await createJob(acme, { questions: [certificate()] });
      const applicant = newApplicant();
      await openForm(page, job);
      await fillContact(page, applicant);
      await next(page);
      await upload(page, 'Certificate', PDF_CV.path);
      const files = step(page, 'Certificate');
      await files.getByText('Drop a different file here, or browse').drop({ files: [DOCX_CV.path, PDF_CV.path] });
      await expect(files.getByText('Add one file at a time.')).toBeVisible();
      await expect(files.getByText('uploaded')).toBeVisible();
      await expect(files.getByText(PDF_CV.fileName)).toBeVisible();
      await expect(files.getByText(DOCX_CV.fileName)).toHaveCount(0);
      await send(page);
      await expectSent(page, job);

      const sheet = await openCandidate((await newVisitor(acme.recruiter)).page, job, applicant.name);
      await expect(sheet.getByRole('button', { name: `Download ${PDF_CV.fileName}` })).toBeVisible();
    });

    test('a removed CV is not sent, and what it filled in goes with it', async ({ page, newVisitor }) => {
      const acme = await createCompany({ members: ['recruiter'] });
      const job = await createJob(acme, { cvMode: 'optional' });
      const applicant = newApplicant();
      await openForm(page, job);
      await upload(page, 'Upload your CV (optional)', PDF_CV.path);
      await expect(page.getByRole('status').filter({ hasText: 'Filled from your CV' })).toBeVisible();
      await page.getByRole('button', { name: `Remove ${PDF_CV.fileName}` }).click();
      await expect(step(page, 'Upload your CV (optional)').getByText(PDF_CV.fileName)).toHaveCount(0);
      await page.getByRole('button', { name: 'Skip' }).click();
      await expect(page.getByRole('textbox', { name: "What's your full name?" })).toHaveValue('');
      await fillContact(page, applicant);
      await send(page);
      await expectSent(page, job);

      const sheet = await openCandidate((await newVisitor(acme.recruiter)).page, job, applicant.name);
      await expect(sheet.getByText('No CV attached.')).toBeVisible();
    });

    test('the recruiter gets the file that replaced the first one', async ({ page, newVisitor }) => {
      const acme = await createCompany({ members: ['recruiter'] });
      const job = await createJob(acme, { questions: [certificate()], cvMode: 'required' });
      await openForm(page, job);
      await upload(page, 'Upload your CV', PDF_CV.path);
      await page.getByRole('button', { name: `Remove ${PDF_CV.fileName}` }).click();
      await upload(page, 'Upload your CV', DOCX_CV.path);
      await next(page);
      // The second CV filled this in, over what the first one had.
      await expect(page.getByRole('textbox', { name: "What's your full name?" })).toHaveValue(DOCX_CV.name);
      for (let contactStep = 0; contactStep < 3; contactStep++) await next(page);
      await upload(page, 'Certificate', { name: 'first.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n') });
      await step(page, 'Certificate').getByLabel('or browse').setInputFiles({ name: 'second.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n') });
      await expect(step(page, 'Certificate').getByText('second.pdf')).toBeVisible();
      await expect(step(page, 'Certificate').getByText('uploaded')).toBeVisible();
      await send(page);
      await expectSent(page, job);

      const sheet = await openCandidate((await newVisitor(acme.recruiter)).page, job, DOCX_CV.name);
      await expect(sheet.getByRole('button', { name: /^Download / })).toHaveCount(2);
      await expect(sheet.getByRole('button', { name: `Download ${DOCX_CV.fileName}` })).toBeVisible();
      await expect(sheet.getByRole('button', { name: 'Download second.pdf' })).toBeVisible();
    });

    test('an upload that fails offers "Try again", which works', async ({ page }) => {
      const job = await createJob(await createCompany(), { cvMode: 'required' });
      // Only the first try: https://playwright.dev/docs/api/class-page#page-route
      await page.route(`${STORAGE.endpoint}/${STORAGE.bucket}/**`, (route) => route.abort(), { times: 1 });
      await openForm(page, job);
      const cv = step(page, 'Upload your CV');
      await cv.getByLabel('or browse').setInputFiles(PDF_CV.path);
      await expect(cv.getByText('The upload could not reach the server.')).toBeVisible();
      await next(page);
      await expect(cv.getByRole('alert')).toHaveText('Upload your CV to continue.');

      await cv.getByRole('button', { name: `Try uploading ${PDF_CV.fileName} again` }).click();
      await expect(cv.getByText('uploaded')).toBeVisible();
      await next(page);
      await fillContact(page, newApplicant());
      await send(page);
      await expectSent(page, job);
    });
  });

  test('applying twice says so, and the recruiter has one Application', async ({ page, newVisitor }) => {
    const acme = await createCompany({ members: ['recruiter'] });
    const job = await createJob(acme);
    const applicant = newApplicant();
    await openForm(page, job);
    await fillContact(page, applicant);
    await send(page);
    await expectSent(page, job);

    const again = (await newVisitor()).page;
    await openForm(again, job);
    await fillContact(again, { ...applicant, name: 'Hana M.' });
    await send(again);
    await expect(shown(again, "You've already applied for this job.")).toBeVisible();
    await expect(shown(again, 'Application sent')).toHaveCount(0);

    const recruiter = (await newVisitor(acme.recruiter)).page;
    await recruiter.goto(`/dashboard/${acme.slug}/jobs/${job.slug}/candidates`);
    await expect(recruiter.getByRole('link', { name: applicant.name, exact: true })).toBeVisible();
    await expect(recruiter.getByRole('link', { name: 'Hana M.', exact: true })).toHaveCount(0);
  });

  test('Screening rules reject and flag without telling the Applicant, and the recruiter sees why', async ({ page, newVisitor }) => {
    const acme = await createCompany({ members: ['recruiter'] });
    const permit = question('yes_no', 'Work permit', { required: true });
    const years = question('number', 'Years of experience', { required: true });
    const job = await createJob(acme, { questions: [permit, years] });
    await acme.owner.api.ok('PUT', `${job.path}/screening-rules`, {
      rules: [
        { id: randomUUID(), questionKey: permit.key, outcome: 'reject', condition: { type: 'yes_no', answer: true } },
        { id: randomUUID(), questionKey: years.key, outcome: 'flag', condition: { type: 'number', op: 'min', value: 5 } },
      ],
    });
    const applyWith = async (applicantPage: Page, name: string, hasPermit: 'Yes' | 'No', yearsAnswer: string) => {
      await openForm(applicantPage, job);
      await fillContact(applicantPage, newApplicant(name));
      await next(applicantPage);
      await applicantPage.getByRole('radio', { name: hasPermit, exact: true }).check();
      await next(applicantPage);
      await applicantPage.getByRole('spinbutton', { name: 'Years of experience' }).fill(yearsAnswer);
      await send(applicantPage);
      await expectSent(applicantPage, job);
      return applicantPage.getByRole('main').innerText();
    };
    const seenByTheRejected = await applyWith(page, 'Rana Rejected', 'No', '8');
    const seenByTheFlagged = await applyWith((await newVisitor()).page, 'Farid Flagged', 'Yes', '2');
    expect(seenByTheRejected).toBe(seenByTheFlagged);

    const recruiter = (await newVisitor(acme.recruiter)).page;
    const rejected = await openCandidate(recruiter, job, 'Rana Rejected');
    await expect(rejected.getByRole('alert').filter({ hasText: 'Rejected automatically' })).toContainText('Work permit was No, expected Yes');
    await expect(rejected.getByRole('combobox', { name: 'Move to stage' })).toContainText('Rejected');
    await expect(rejected.getByText('Flagged: 1 screening flag')).toHaveCount(0);

    const flagged = await openCandidate(recruiter, job, 'Farid Flagged');
    await expect(flagged.getByRole('alert').filter({ hasText: 'Flagged: 1 screening flag' })).toContainText('Years of experience was 2, minimum 5');
    await expect(flagged.getByRole('combobox', { name: 'Move to stage' })).toContainText('Applied');
    await expect(flagged.getByText('Rejected automatically')).toHaveCount(0);
  });

  test('a closed Job and an unknown address show the not-found page', async ({ page }) => {
    const acme = await createCompany();
    const job = await createJob(acme);
    await acme.owner.api.ok('POST', `${job.path}/close`);
    for (const address of [`/${acme.slug}/${job.slug}`, `/${acme.slug}/no-such-job`, `/no-such-company-${randomUUID().slice(0, 8)}/${job.slug}`]) {
      await page.goto(address);
      await expect(shown(page, "This job isn't accepting applications")).toBeVisible();
      await expect(page.getByRole('link', { name: 'Go to Farraza' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Apply now' })).toHaveCount(0);
      await expect(page.getByText(job.title)).toHaveCount(0);
    }
  });

  test('the whole form works at 375 px wide', async ({ page, newVisitor }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    const acme = await createCompany({ members: ['recruiter'] });
    const job = await createJob(acme, {
      cvMode: 'required',
      questions: [
        question('single_select', 'Which of these shifts suits you best during the first three months?', {
          required: true,
          config: { options: options('Morning, from seven to three', 'Night, from eleven to seven') },
        }),
        question('date', 'Start date', { required: true }),
        question('long_text', 'Why this job?', { required: true }),
      ],
    });
    // The card hides what sticks out of it, so the page's own width says nothing.
    const fits = async () => {
      const tooWide = await page.getByRole('main').evaluate((main) =>
        [...main.querySelectorAll('*')].filter((element) => element.getBoundingClientRect().right > window.innerWidth).map((element) => element.outerHTML.slice(0, 200)),
      );
      expect(tooWide).toEqual([]);
    };

    await openForm(page, job);
    await upload(page, 'Upload your CV', PDF_CV.path);
    await fits();
    await next(page);
    await fillContact(page, newApplicant());
    await fits();
    await next(page);
    await page.getByRole('radio', { name: 'Night, from eleven to seven' }).check();
    await fits();
    await next(page);
    await pickFirstOfMarch2027(page, 'Start date');
    await fits();
    await next(page);
    await page.getByRole('textbox', { name: 'Why this job?' }).fill('It is close to home.');
    await fits();
    await send(page);
    await expectSent(page, job);
    await fits();

    const sheet = await openCandidate((await newVisitor(acme.recruiter)).page, job, 'Hana Mansour');
    await expect(sheet.getByRole('definition').filter({ hasText: 'Night, from eleven to seven' })).toBeVisible();
    await expect(sheet.getByRole('definition').filter({ hasText: 'March 1, 2027' })).toBeVisible();
  });

  test('the sixth try from one visitor is refused with "Too many attempts"', async ({ page, visitorAddress, faults }) => {
    const job = await createJob(await createCompany());
    // Already applied, so every try before the limit gives that answer.
    const { name, email, phone } = await apply(job);
    const tries = await faults.watch({ visitor: visitorAddress, method: 'POST', path: /\/applications$/ });
    await openForm(page, job);
    await fillContact(page, { name, email, phone });
    for (let attempt = 1; attempt <= 6; attempt++) {
      const answered = page.waitForResponse((response) => response.request().method() === 'POST');
      await send(page);
      await answered;
      const answer = attempt <= 5 ? "You've already applied for this job." : 'Too many attempts. Wait a few minutes and try again.';
      await expect(shown(page, answer)).toBeVisible();
      expect(await tries.requests()).toHaveLength(attempt);
    }
    await expect(page.getByRole('textbox', { name: "What's your phone number?" })).toHaveValue(phone);
  });
});
