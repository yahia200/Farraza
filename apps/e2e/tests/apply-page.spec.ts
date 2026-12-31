/** The public apply page, from "Apply now" to what the recruiter sees. */
import { randomUUID } from 'node:crypto';
import { rm, utimes, writeFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { STORAGE } from '../setup/settings.ts';
import { expect, test } from '../support/browser.ts';
import { DOCX_CV, PDF_CV } from '../support/cvs.ts';
import { apply, createCompany, createJob, question, requirement, submission, type Job, type Question } from '../support/data.ts';
import { LOGO } from '../support/logo.ts';
import { fillContact, jobPage, next, openApplyForm, pickAndReadCv, pickFile, send, shown, step } from '../support/pages.ts';

type Applicant = Pick<ReturnType<typeof submission>, 'name' | 'email' | 'phone'>;

const newApplicant = (name = 'Hana Mansour'): Applicant => submission({ name });

async function expectSent(page: Page, job: Job): Promise<void> {
  await expect(shown(page, 'Application sent')).toBeVisible();
  await expect(shown(page, `Thanks, ${job.company.name} received your application for ${job.title}. They'll contact you by email.`)).toBeVisible();
}

/** Opens the Candidate from the list, as a recruiter does. */
async function openCandidate(page: Page, job: Job, name: string) {
  await page.goto(`${jobPage(job)}/candidates`);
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

const fileQuestion = (label: string, required = true) =>
  question('file', label, { required, config: { kinds: ['document'], maxSizeMb: 5, maxDurationSeconds: null } });
const certificate = () => fileQuestion('Certificate');
const smallPdf = (name: string) => ({ name, mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n') });

/** Next on this many steps that are answered already, for example by the CV. */
async function passSteps(page: Page, count: number): Promise<void> {
  for (let passed = 0; passed < count; passed++) await next(page);
}

/**
 * Holds the download of the CV reader, which the page makes when a CV is picked, until the test lets it
 * go. To call when the form is open: from then on the page needs no other script.
 */
async function holdCvReader(page: Page) {
  let asked = 0;
  const { promise: released, resolve: release } = Promise.withResolvers<void>();
  await page.route('**/_next/static/chunks/**', async (route) => {
    asked++;
    await released;
    await route.continue();
  });
  return {
    async letGo(): Promise<void> {
      await expect.poll(() => asked).toBeGreaterThan(0);
      release();
    },
  };
}

/** Every file on its way to the bucket: https://playwright.dev/docs/api/class-page#page-route */
const BUCKET = `${STORAGE.endpoint}/${STORAGE.bucket}/**`;

/** Holds each file on its way to the bucket until the test lets the next one go. */
async function holdUploads(page: Page) {
  const held: (() => void)[] = [];
  await page.route(BUCKET, async (route) => {
    await new Promise<void>((resolve) => held.push(resolve));
    await route.continue();
  });
  return {
    async letNextGo(): Promise<void> {
      await expect.poll(() => held.length).toBeGreaterThan(0);
      held.shift()!();
    },
    /** From now on files pass through. One that is held stays held. */
    stop: () => page.unroute(BUCKET),
  };
}

/** Breaks the connection for one file on its way to the bucket: the first, the second... */
async function loseUpload(page: Page, which: number): Promise<void> {
  let files = 0;
  await page.route(BUCKET, (route) => (++files === which ? route.abort() : route.continue()));
}
const NOT_UPLOADED = "We couldn't upload this file. Check your connection and try again.";

/** A file's row on the progress screen. */
const uploadRow = (page: Page, fileName: string) => page.getByRole('listitem').filter({ hasText: fileName });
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

    await openApplyForm(page, job);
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
    await pickFile(page, 'Certificate', PDF_CV.path);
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

      await openApplyForm(page, job);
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
        await openApplyForm(page, job);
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
        await openApplyForm(page, job);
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
        await openApplyForm(page, job);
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
        await openApplyForm(page, job);
        await pickFile(page, 'Upload your CV', cv.path);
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
      await openApplyForm(page, job);
      await page.getByRole('button', { name: 'Skip' }).click();
      const name = page.getByRole('textbox', { name: "What's your full name?" });
      await name.fill('Nadia F. Fahmy');
      await page.getByRole('button', { name: 'Previous' }).click();
      await pickFile(page, 'Upload your CV (optional)', PDF_CV.path);
      // The empty ones are filled in, so the CV was read.
      await expect(page.getByRole('status').filter({ hasText: 'Filled from your CV' })).toBeVisible();
      await next(page);
      await expect(name).toHaveValue('Nadia F. Fahmy');
      await next(page);
      await expect(page.getByRole('textbox', { name: "What's your email address?" })).toHaveValue(PDF_CV.email);
    });

    // The two differ only in the press of Send. The first shows that an answer does come from such a late read.
    for (const pressed of [false, true]) {
      test(`a CV read that ends late fills in ${pressed ? 'nothing after a Send, also one that was refused' : 'an answer that is empty'}`, async ({ page, newVisitor }) => {
        const acme = await createCompany({ members: ['recruiter'] });
        const job = await createJob(acme, {
          cvMode: 'required',
          questions: [question('short_text', 'City', { required: true })],
          requirements: [requirement('Knows PostgreSQL', 'postgresql')],
        });
        const applicant = newApplicant();
        await openApplyForm(page, job);
        const reader = await holdCvReader(page);
        await pickFile(page, 'Upload your CV', PDF_CV.path);
        await next(page);
        await fillContact(page, applicant);
        await next(page);
        const city = page.getByRole('textbox', { name: 'City' });
        await expect(city).toBeVisible();
        if (pressed) {
          await send(page);
          await expect(step(page, 'City').getByRole('alert')).toHaveText('This question needs an answer.');
        }

        await page.getByRole('button', { name: 'Previous' }).click();
        const phone = page.getByRole('textbox', { name: "What's your phone number?" });
        await phone.fill('');
        await reader.letGo();
        if (!pressed) {
          await expect(phone).toHaveValue(PDF_CV.phone);
          return;
        }
        // Nothing on the page says that the read is over, so this gives it the time of a few steps.
        await next(page);
        await expect(step(page, "What's your phone number?").getByRole('alert')).toHaveText('Enter your phone number.');
        await page.getByRole('button', { name: 'Previous' }).click();
        await next(page);
        await expect(phone).toHaveValue('');

        await phone.fill(applicant.phone);
        await next(page);
        await city.fill('Cairo');
        await send(page);
        await expectSent(page, job);
        // The CV was read after all: its text was sent.
        const sheet = await openCandidate((await newVisitor(acme.recruiter)).page, job, applicant.name);
        await expect(sheet.getByRole('region', { name: 'Requirements' }).getByText('Keywords: Matched: postgresql')).toBeVisible();
      });
    }
  });

  test.describe('files', () => {
    test('a wrong type or a file that is too large is refused, and nothing is uploaded', async ({ page, visitorAddress, faults }) => {
      const job = await createJob(await createCompany(), { cvMode: 'required' });
      const uploads = await faults.watch({ visitor: visitorAddress, path: /\/uploads$/ });
      await openApplyForm(page, job);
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

    test('nothing is uploaded before Send, nor by a Send with an answer missing', async ({ page, visitorAddress, faults }) => {
      const job = await createJob(await createCompany(), { cvMode: 'required', questions: [question('short_text', 'City', { required: true })] });
      const uploads = await faults.watch({ visitor: visitorAddress, path: /\/uploads$/ });
      await openApplyForm(page, job);
      // The CV fills in the contact steps all the same.
      await pickAndReadCv(page, PDF_CV.path);
      await next(page);
      await expect(page.getByRole('textbox', { name: "What's your full name?" })).toHaveValue(PDF_CV.name);
      await passSteps(page, 3);
      const city = page.getByRole('textbox', { name: 'City' });
      await expect(city).toBeVisible();
      await send(page);
      await expect(step(page, 'City').getByRole('alert')).toBeVisible();
      expect(await uploads.settled()).toEqual([]);

      await city.fill('Cairo');
      await send(page);
      await expectSent(page, job);
      expect(await uploads.settled()).toEqual([`POST ${job.publicPath}/uploads`]);
    });

    test('after Send the page names the file that is uploading and those that wait, and then says that it is sending', async ({ page, visitorAddress, faults }) => {
      const job = await createJob(await createCompany(), { questions: [certificate()], cvMode: 'required' });
      const uploads = await holdUploads(page);
      await faults.delay({ visitor: visitorAddress, path: /\/applications$/ }, 2_000);
      await openApplyForm(page, job);
      await pickAndReadCv(page, PDF_CV.path);
      await passSteps(page, 4);
      await pickFile(page, 'Certificate', smallPdf('diploma.pdf'));
      await send(page);

      await expect(page.getByRole('heading', { name: 'Uploading your files' })).toBeFocused();
      await expect(page.getByRole('progressbar', { name: 'Uploading your files' })).toBeVisible();
      await expect(uploadRow(page, PDF_CV.fileName)).toContainText('Uploading');
      await expect(uploadRow(page, 'diploma.pdf')).toContainText('waiting');
      await expect(page.getByRole('status').filter({ hasText: 'Uploading' })).toHaveText(`Uploading ${PDF_CV.fileName}.`);
      await expect(page.getByRole('button', { name: 'Send application' })).toHaveCount(0);

      await uploads.letNextGo();
      await expect(uploadRow(page, PDF_CV.fileName)).toContainText('uploaded');
      await expect(uploadRow(page, 'diploma.pdf')).toContainText('Uploading');
      await expect(page.getByRole('status').filter({ hasText: 'Uploading' })).toHaveText(`${PDF_CV.fileName} uploaded. Uploading diploma.pdf.`);

      await uploads.letNextGo();
      await expect(shown(page, 'Sending your application…')).toBeVisible();
      await expectSent(page, job);
    });

    test('another kind of file renamed to .pdf is refused at Send, and only its replacement is uploaded again', async ({ page, visitorAddress, faults }) => {
      const job = await createJob(await createCompany(), { questions: [certificate()], cvMode: 'required' });
      const uploads = await faults.watch({ visitor: visitorAddress, path: /\/uploads$/ });
      await openApplyForm(page, job);
      await pickFile(page, 'Upload your CV', { name: 'cv.pdf', mimeType: 'application/pdf', buffer: LOGO.buffer });
      await next(page);
      await fillContact(page, newApplicant());
      await next(page);
      await pickFile(page, 'Certificate', smallPdf('diploma.pdf'));
      await send(page);
      const cv = step(page, 'Upload your CV');
      await expect(cv.getByRole('alert')).toHaveText("That file isn't really a PDF or DOCX. Upload your CV as a PDF or DOCX file.");
      await expect(cv.getByText('cv.pdf')).toHaveCount(0);
      expect(await uploads.requests()).toHaveLength(2);

      await pickFile(page, 'Upload your CV', PDF_CV.path);
      await passSteps(page, 4);
      await expect(step(page, 'Certificate').getByText('diploma.pdf')).toBeVisible();
      await send(page);
      await expectSent(page, job);
      expect(await uploads.settled()).toHaveLength(3);
    });

    test('two files dropped at once are refused, and the first file stays', async ({ page, newVisitor }) => {
      const acme = await createCompany({ members: ['recruiter'] });
      const job = await createJob(acme, { questions: [certificate()] });
      const applicant = newApplicant();
      await openApplyForm(page, job);
      await fillContact(page, applicant);
      await next(page);
      await pickFile(page, 'Certificate', PDF_CV.path);
      const files = step(page, 'Certificate');
      await files.getByText('Drop a different file here, or browse').drop({ files: [DOCX_CV.path, PDF_CV.path] });
      await expect(files.getByText('Add one file at a time.')).toBeVisible();
      await expect(files.getByText('uploads when you send')).toBeVisible();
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
      await openApplyForm(page, job);
      await pickFile(page, 'Upload your CV (optional)', PDF_CV.path);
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
      await openApplyForm(page, job);
      await pickFile(page, 'Upload your CV', PDF_CV.path);
      await page.getByRole('button', { name: `Remove ${PDF_CV.fileName}` }).click();
      await pickFile(page, 'Upload your CV', DOCX_CV.path);
      await next(page);
      // The second CV filled this in, over what the first one had.
      await expect(page.getByRole('textbox', { name: "What's your full name?" })).toHaveValue(DOCX_CV.name);
      await passSteps(page, 3);
      await pickFile(page, 'Certificate', smallPdf('first.pdf'));
      await pickFile(page, 'Certificate', smallPdf('second.pdf'));
      await expect(step(page, 'Certificate').getByText('second.pdf')).toBeVisible();
      await expect(step(page, 'Certificate').getByText('first.pdf')).toHaveCount(0);
      await send(page);
      await expectSent(page, job);

      const sheet = await openCandidate((await newVisitor(acme.recruiter)).page, job, DOCX_CV.name);
      await expect(sheet.getByRole('button', { name: /^Download / })).toHaveCount(2);
      await expect(sheet.getByRole('button', { name: `Download ${DOCX_CV.fileName}` })).toBeVisible();
      await expect(sheet.getByRole('button', { name: 'Download second.pdf' })).toBeVisible();
    });

    test('a failed upload is tried again from the progress screen, without a second upload of the others', async ({ page, newVisitor, visitorAddress, faults }) => {
      const acme = await createCompany({ members: ['recruiter'] });
      const job = await createJob(acme, { questions: [certificate(), fileQuestion('Portfolio')], cvMode: 'required' });
      const calls = await faults.watch({ visitor: visitorAddress, method: 'POST', path: /\/(uploads|applications)$/ });
      const upload = `POST ${job.publicPath}/uploads`;
      await loseUpload(page, 2);
      await openApplyForm(page, job);
      await pickAndReadCv(page, PDF_CV.path);
      await passSteps(page, 4);
      await pickFile(page, 'Certificate', smallPdf('diploma.pdf'));
      await next(page);
      await pickFile(page, 'Portfolio', smallPdf('drawings.pdf'));
      await send(page);

      await expect(page.getByRole('heading', { name: "Your application isn't sent yet" })).toBeVisible();
      await expect(uploadRow(page, 'diploma.pdf')).toContainText(NOT_UPLOADED);
      await expect(uploadRow(page, 'drawings.pdf')).toContainText('uploaded');
      expect(await calls.settled(), 'the third file was uploaded, and nothing was sent').toEqual([upload, upload, upload]);

      await page.getByRole('button', { name: 'Try again: diploma.pdf' }).click();
      await expectSent(page, job);
      expect(await calls.settled()).toEqual([upload, upload, upload, upload, `POST ${job.publicPath}/applications`]);

      const sheet = await openCandidate((await newVisitor(acme.recruiter)).page, job, PDF_CV.name);
      await expect(sheet.getByRole('button', { name: /^Download / })).toHaveCount(3);
      await expect(sheet.getByRole('button', { name: 'Download diploma.pdf' })).toBeVisible();
    });

    test('going back after a failed upload leads to its question, and the next Send uploads only that file', async ({ page, visitorAddress, faults }) => {
      const job = await createJob(await createCompany(), { questions: [certificate(), fileQuestion('Portfolio')] });
      const uploads = await faults.watch({ visitor: visitorAddress, path: /\/uploads$/ });
      await loseUpload(page, 1);
      await openApplyForm(page, job);
      await fillContact(page, newApplicant());
      await next(page);
      await pickFile(page, 'Certificate', smallPdf('diploma.pdf'));
      await next(page);
      await pickFile(page, 'Portfolio', smallPdf('drawings.pdf'));
      await send(page);
      await expect(uploadRow(page, 'diploma.pdf')).toContainText(NOT_UPLOADED);
      await page.getByRole('button', { name: 'Back to my answers' }).click();

      const failed = step(page, 'Certificate');
      await expect(failed).toBeFocused();
      await expect(failed.getByText(NOT_UPLOADED)).toBeVisible();
      await expect(failed.getByText('diploma.pdf')).toBeVisible();
      await next(page);
      await expect(step(page, 'Portfolio').getByText('drawings.pdf')).toBeVisible();
      await send(page);
      await expectSent(page, job);
      expect(await uploads.settled()).toHaveLength(3);
    });

    test('Skip on an optional question whose upload failed sends without that file, and keeps a file that is fine', async ({ page, newVisitor, visitorAddress, faults }) => {
      const acme = await createCompany({ members: ['recruiter'] });
      const job = await createJob(acme, { questions: [fileQuestion('Certificate', false), fileQuestion('Portfolio', false)] });
      const applicant = newApplicant();
      const uploads = await faults.watch({ visitor: visitorAddress, path: /\/uploads$/ });
      await loseUpload(page, 2);
      await openApplyForm(page, job);
      await fillContact(page, applicant);
      await next(page);
      await pickFile(page, 'Certificate (optional)', smallPdf('diploma.pdf'));
      await page.getByRole('button', { name: 'Skip' }).click();
      await pickFile(page, 'Portfolio (optional)', smallPdf('drawings.pdf'));
      await send(page);
      await expect(uploadRow(page, 'drawings.pdf')).toContainText(NOT_UPLOADED);
      await page.getByRole('button', { name: 'Back to my answers' }).click();
      await expect(step(page, 'Portfolio (optional)').getByText(NOT_UPLOADED)).toBeVisible();

      // On the last step Skip sends the application.
      await page.getByRole('button', { name: 'Skip' }).click();
      await expectSent(page, job);
      expect(await uploads.settled(), 'one for each file, at the first Send').toHaveLength(2);

      const sheet = await openCandidate((await newVisitor(acme.recruiter)).page, job, applicant.name);
      await expect(sheet.getByRole('button', { name: 'Download diploma.pdf' })).toBeVisible();
      await expect(sheet.getByRole('button', { name: /^Download / })).toHaveCount(1);
    });

    test('Skip on an optional CV whose upload failed sends without it, and what it filled in goes with it', async ({ page, newVisitor, visitorAddress, faults }) => {
      const acme = await createCompany({ members: ['recruiter'] });
      const job = await createJob(acme, { cvMode: 'optional' });
      const applicant = newApplicant();
      const uploads = await faults.watch({ visitor: visitorAddress, path: /\/uploads$/ });
      await loseUpload(page, 1);
      await openApplyForm(page, job);
      await pickFile(page, 'Upload your CV (optional)', PDF_CV.path);
      await expect(page.getByRole('status').filter({ hasText: 'Filled from your CV' })).toBeVisible();
      await passSteps(page, 3);
      await send(page);
      await expect(uploadRow(page, PDF_CV.fileName)).toContainText(NOT_UPLOADED);
      await page.getByRole('button', { name: 'Back to my answers' }).click();
      await expect(step(page, 'Upload your CV (optional)').getByText(NOT_UPLOADED)).toBeVisible();

      await page.getByRole('button', { name: 'Skip' }).click();
      await expect(page.getByRole('textbox', { name: "What's your full name?" })).toHaveValue('');
      await fillContact(page, applicant);
      await send(page);
      await expectSent(page, job);
      expect(await uploads.settled(), 'the one of the first Send').toHaveLength(1);

      const sheet = await openCandidate((await newVisitor(acme.recruiter)).page, job, applicant.name);
      await expect(sheet.getByText('No CV attached.')).toBeVisible();
    });

    test('going back in the middle of an upload keeps the answers and the finished file, and a replaced file is the one sent', async ({ page, newVisitor, visitorAddress, faults }) => {
      const acme = await createCompany({ members: ['recruiter'] });
      const job = await createJob(acme, { questions: [certificate()], cvMode: 'required' });
      const calls = await faults.watch({ visitor: visitorAddress, method: 'POST', path: /\/(uploads|applications)$/ });
      const upload = `POST ${job.publicPath}/uploads`;
      const held = await holdUploads(page);
      await openApplyForm(page, job);
      await pickAndReadCv(page, PDF_CV.path);
      await passSteps(page, 4);
      await pickFile(page, 'Certificate', smallPdf('first.pdf'));
      await send(page);
      await held.letNextGo();
      await expect(uploadRow(page, 'first.pdf')).toContainText('Uploading');
      await page.getByRole('button', { name: 'Back to my answers' }).click();

      await expect(step(page, 'Certificate').getByText('first.pdf')).toBeVisible();
      expect(await calls.settled(), 'nothing was sent').toEqual([upload, upload]);
      await held.stop();
      await pickFile(page, 'Certificate', smallPdf('second.pdf'));
      await expect(step(page, 'Certificate').getByText('first.pdf')).toHaveCount(0);
      await send(page);
      await expectSent(page, job);
      expect(await calls.settled()).toEqual([upload, upload, upload, `POST ${job.publicPath}/applications`]);

      const sheet = await openCandidate((await newVisitor(acme.recruiter)).page, job, PDF_CV.name);
      await expect(sheet.getByRole('button', { name: /^Download / })).toHaveCount(2);
      await expect(sheet.getByRole('button', { name: 'Download second.pdf' })).toBeVisible();
    });

    test('files that were changed or deleted after the pick are asked for again, and nothing is uploaded', async ({ page, visitorAddress, faults }, testInfo) => {
      const job = await createJob(await createCompany(), { questions: [certificate(), fileQuestion('Portfolio')] });
      const uploads = await faults.watch({ visitor: visitorAddress, path: /\/uploads$/ });
      // On the disk: a file that Playwright gets as a buffer can't change.
      const changed = testInfo.outputPath('diploma.pdf');
      const deleted = testInfo.outputPath('drawings.pdf');
      for (const path of [changed, deleted]) await writeFile(path, '%PDF-1.4\n');
      await openApplyForm(page, job);
      await fillContact(page, newApplicant());
      await next(page);
      await pickFile(page, 'Certificate', changed);
      await next(page);
      await pickFile(page, 'Portfolio', deleted);
      await writeFile(changed, '%PDF-1.4\nA newer version\n');
      // Chromium compares the time of the last change by the second.
      await utimes(changed, new Date(), new Date(Date.now() + 60_000));
      await rm(deleted);
      await send(page);

      const gone = 'Your file was moved, changed or deleted after you picked it. Pick it again.';
      await expect(step(page, 'Certificate').getByRole('alert')).toHaveText(gone);
      await expect(step(page, 'Certificate').getByText('diploma.pdf')).toHaveCount(0);
      expect(await uploads.settled()).toEqual([]);

      await pickFile(page, 'Certificate', smallPdf('diploma.pdf'));
      await next(page);
      await expect(step(page, 'Portfolio').getByRole('alert')).toHaveText(gone);
      await pickFile(page, 'Portfolio', smallPdf('drawings.pdf'));
      await send(page);
      await expectSent(page, job);
    });

    for (const [status, message] of [
      [429, 'Too many uploads. Wait a few minutes and try again.'],
      [404, 'This job just stopped accepting applications.'],
    ] as const) {
      test(`a refusal of all uploads (${status}) is shown once, and the files stay`, async ({ page, visitorAddress, faults }) => {
        const job = await createJob(await createCompany(), { questions: [certificate(), fileQuestion('Portfolio')] });
        const refused = await faults.answer({ visitor: visitorAddress, path: /\/uploads$/ }, status);
        await openApplyForm(page, job);
        await fillContact(page, newApplicant());
        await next(page);
        await pickFile(page, 'Certificate', smallPdf('diploma.pdf'));
        await next(page);
        await pickFile(page, 'Portfolio', smallPdf('drawings.pdf'));
        await send(page);
        await expect(shown(page, message)).toBeVisible();
        expect(await refused.settled(), 'the second file was not asked for').toHaveLength(1);

        await refused.remove();
        await expect(step(page, 'Portfolio').getByText('drawings.pdf')).toBeVisible();
        await send(page);
        await expectSent(page, job);
      });
    }

    test('closing the page during an upload asks first, and no more after going back', async ({ page }) => {
      const job = await createJob(await createCompany(), { cvMode: 'required' });
      await holdUploads(page);
      await openApplyForm(page, job);
      await pickAndReadCv(page, PDF_CV.path);
      await passSteps(page, 3);
      await send(page);
      await expect(uploadRow(page, PDF_CV.fileName)).toContainText('Uploading');
      const asked: string[] = [];
      page.on('dialog', (dialog) => {
        asked.push(dialog.type());
        return dialog.dismiss();
      });
      // https://playwright.dev/docs/api/class-page#page-close
      await page.close({ runBeforeUnload: true });
      await expect.poll(() => asked).toEqual(['beforeunload']);
      await expect(uploadRow(page, PDF_CV.fileName)).toContainText('Uploading');

      await page.getByRole('button', { name: 'Back to my answers' }).click();
      await expect(page.getByRole('button', { name: 'Send application' })).toBeVisible();
      await page.reload();
      await expect(page.getByRole('button', { name: 'Apply now' })).toBeVisible();
      expect(asked).toEqual(['beforeunload']);
    });
  });

  test('applying twice says so, and the recruiter has one Application', async ({ page, newVisitor }) => {
    const acme = await createCompany({ members: ['recruiter'] });
    const job = await createJob(acme);
    const applicant = newApplicant();
    await openApplyForm(page, job);
    await fillContact(page, applicant);
    await send(page);
    await expectSent(page, job);

    const again = (await newVisitor()).page;
    await openApplyForm(again, job);
    await fillContact(again, { ...applicant, name: 'Hana M.' });
    await send(again);
    await expect(shown(again, "You've already applied for this job.")).toBeVisible();
    await expect(shown(again, 'Application sent')).toHaveCount(0);

    const recruiter = (await newVisitor(acme.recruiter)).page;
    await recruiter.goto(`${jobPage(job)}/candidates`);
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
      await openApplyForm(applicantPage, job);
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

    await openApplyForm(page, job);
    await pickAndReadCv(page, PDF_CV.path);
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
    const uploads = await holdUploads(page);
    await send(page);
    await expect(uploadRow(page, PDF_CV.fileName)).toContainText('Uploading');
    await fits();
    await uploads.letNextGo();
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
    await openApplyForm(page, job);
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
