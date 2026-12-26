/** Reads the emails the API sent, from Mailpit. Its API: https://mailpit.axllent.org/docs/api-v1/ */
import { expect } from '@playwright/test';
import { MAILPIT_URL } from '../setup/settings.ts';

export interface Email {
  subject: string;
  html: string;
}

async function mailpit<T>(path: string): Promise<T> {
  const response = await fetch(`${MAILPIT_URL}/api/v1${path}`);
  if (!response.ok) throw new Error(`Mailpit answered ${response.status} for ${path}`);
  return response.json() as Promise<T>;
}

/** Every email with this subject sent to this address so far, newest first. */
export async function emailsTo(address: string, subject: string): Promise<Email[]> {
  const query = new URLSearchParams({ query: `to:"${address}" subject:"${subject}"` });
  const { messages } = await mailpit<{ messages: { ID: string }[] }>(`/search?${query}`);
  return Promise.all(
    messages.map(async ({ ID }) => {
      const { Subject, HTML } = await mailpit<{ Subject: string; HTML: string }>(`/message/${ID}`);
      return { subject: Subject, html: HTML };
    }),
  );
}

/** Waits until `count` such emails are there and returns the newest: for "Send a new link", wait for the second. */
export async function waitForEmail(address: string, subject: string, count = 1): Promise<Email> {
  let found: Email[] = [];
  await expect
    .poll(async () => (found = await emailsTo(address, subject)).length, { message: `emails "${subject}" to ${address}` })
    .toBeGreaterThanOrEqual(count);
  return found[0]!;
}

/** The address behind the only link of an email. */
export function linkIn({ subject, html }: Email): string {
  const links = [...html.matchAll(/href="([^"]+)"/g)].map(([, href]) => href!.replaceAll('&amp;', '&'));
  if (links.length !== 1) throw new Error(`"${subject}" has ${links.length} links, expected one:\n${html}`);
  return links[0]!;
}
