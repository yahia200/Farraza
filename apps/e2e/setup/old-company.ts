/**
 * How the `@upgrade` test signs in to a Company from before the upgrade. Every full run makes such a
 * Company, and the run after an upgrade reads it back.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../../../scripts/local-db.mjs';

export interface OldCompany {
  owner: { email: string; password: string };
  company: { name: string; slug: string };
  job: { slug: string };
  /** The name on its only Application. */
  applicant: string;
}

/** Written by the test that makes one for the next release run. Playwright empties this folder when a run starts. */
export const NEXT_OLD_COMPANY_FILE = join(ROOT, 'apps/e2e/test-results/old-company.json');

/** Set by run.ts when the database has old data: the file of the Company in it. */
export const OLD_COMPANY_VARIABLE = 'E2E_OLD_COMPANY_FILE';

export const writeOldCompany = (company: OldCompany) => writeFileSync(NEXT_OLD_COMPANY_FILE, JSON.stringify(company, null, 2));

export function readOldCompany(): OldCompany {
  const file = process.env[OLD_COMPANY_VARIABLE];
  if (!file) throw new Error('There is no old data in this database. The @upgrade test runs through `pnpm e2e --release` only.');
  return JSON.parse(readFileSync(file, 'utf8')) as OldCompany;
}
