/** Addresses, controls and the steps of the apply form that several specs use. What only one spec needs stays there. */
import { type Locator, type Page, expect } from '@playwright/test';
import type { Job, submission } from './data.ts';

/** What a Job's addresses are made of. */
type JobAddress = Pick<Job, 'slug'> & { company: { slug: string } };

/** For Members. Its tabs are below it: `${jobPage(job)}/candidates?view=board`. */
export const jobPage = ({ company, slug }: JobAddress) => `/dashboard/${company.slug}/jobs/${slug}`;
/** For Applicants. */
export const applyPage = ({ company, slug }: JobAddress) => `/${company.slug}/${slug}`;

/** A toast is a dialog named by its title. */
export const toast = (page: Page, title: string | RegExp) => page.getByRole('dialog', { name: title });
/** This whole text on screen. For the apply page, where only the progress of a Send has a heading. */
export const shown = (page: Page, text: string) => page.getByText(text, { exact: true }).filter({ visible: true });

/** What onboarding and "Add company" show once the name is confirmed. */
export const webAddress = (page: Page) => page.getByRole('group', { name: /^Web address for / });
/** The Company's part of the web address on screen, which has to be one of this web app. */
export async function shownSlug(page: Page): Promise<string> {
  const line = webAddress(page).getByText(`${new URL(page.url()).host}/`);
  await expect(line).toBeVisible();
  return (await line.innerText()).split('/')[1]!;
}
/** Types the name and goes on to the web address, on either screen. Returns the slug that is shown. */
export async function nameCompany(page: Page, name: string): Promise<string> {
  await page.getByRole('textbox', { name: 'Company name' }).fill(name);
  await page.getByRole('button', { name: 'Continue' }).click();
  return shownSlug(page);
}

export async function openApplyForm(page: Page, job: JobAddress): Promise<void> {
  await page.goto(applyPage(job));
  await page.getByRole('button', { name: 'Apply now' }).click();
}

/** The step on screen, by its question. The other steps are in the page too, hidden. */
export const step = (page: Page, title: string): Locator => page.getByRole('group', { name: title, exact: true });
export const next = (page: Page) => page.getByRole('button', { name: 'Next', exact: true }).click();
export const send = (page: Page) => page.getByRole('button', { name: 'Send application' }).click();

/** Fills in the three contact steps, and leaves the page on the last one. */
export async function fillContact(page: Page, { name, email, phone }: Pick<ReturnType<typeof submission>, 'name' | 'email' | 'phone'>): Promise<void> {
  await page.getByRole('textbox', { name: "What's your full name?" }).fill(name);
  await next(page);
  await page.getByRole('textbox', { name: "What's your email address?" }).fill(email);
  await next(page);
  await page.getByRole('textbox', { name: "What's your phone number?" }).fill(phone);
}

/** Puts a file in the step's file box, and waits until it is ready. It is uploaded at Send. */
export async function pickFile(page: Page, title: string, file: string | { name: string; mimeType: string; buffer: Buffer }): Promise<void> {
  await step(page, title).getByLabel('or browse').setInputFiles(file);
  await expect(step(page, title).getByText('uploads when you send')).toBeVisible();
}

/**
 * Picks a CV and waits until the page has filled in the contact steps from it. To call before
 * `fillContact`: a value that arrives while the test types into the same box comes out twice.
 */
export async function pickAndReadCv(page: Page, file: string): Promise<void> {
  await pickFile(page, 'Upload your CV', file);
  await expect(page.getByRole('status').filter({ hasText: 'Filled from your CV' })).toBeVisible();
}
