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
/** This whole text on screen. For the apply page, which has no headings. */
export const shown = (page: Page, text: string) => page.getByText(text, { exact: true }).filter({ visible: true });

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

/** Puts a file in the step's file box, and waits until it is stored. */
export async function upload(page: Page, title: string, file: string | { name: string; mimeType: string; buffer: Buffer }): Promise<void> {
  await step(page, title).getByLabel('or browse').setInputFiles(file);
  await expect(step(page, title).getByText('uploaded')).toBeVisible();
}

/**
 * Uploads a CV and waits until the page has filled in the contact steps from it. To call before
 * `fillContact`: a value that arrives while the test types into the same box comes out twice.
 */
export async function uploadAndReadCv(page: Page, file: string): Promise<void> {
  await upload(page, 'Upload your CV', file);
  await expect(page.getByRole('status').filter({ hasText: 'Filled from your CV' })).toBeVisible();
}
