/**
 * Invented CVs, with what the apply page should read from each. 555-0100 to 555-0199 are kept for
 * fiction, so the numbers belong to nobody: https://en.wikipedia.org/wiki/555_(telephone_number)
 * After a change here, make the files again: `node apps/e2e/support/cvs/make-cvs.ts`.
 */
import { join } from 'node:path';

export interface InventedCv {
  /** For `setInputFiles`. */
  path: string;
  fileName: string;
  name: string;
  email: string;
  /** As the apply form shows it when it was read from the CV (E.164). */
  phone: string;
}

const invented = (fileName: string, person: Pick<InventedCv, 'name' | 'email' | 'phone'>): InventedCv => ({
  path: join(import.meta.dirname, 'cvs', fileName),
  fileName,
  ...person,
});

export const PDF_CV = invented('nadia-fahmy.pdf', { name: 'Nadia Fahmy', email: 'nadia.fahmy@example.com', phone: '+12025550142' });
export const DOCX_CV = invented('omar-saleh.docx', { name: 'Omar Saleh', email: 'omar.saleh@example.com', phone: '+12025550143' });
