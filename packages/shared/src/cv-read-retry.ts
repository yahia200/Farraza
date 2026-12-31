/**
 * When the apply form reads a CV a second time (ADR-0006, "One more read"). Pure, so it is tested
 * here; the reading is `apps/web/lib/cv-reader.ts` and the hook that asks is
 * `apps/web/components/apply/use-cv-autofill.ts`. None of this is ever sent: the submit carries only
 * the text and its status.
 */

/**
 * Why a read gave no text.
 * - `reader_not_loaded`: the PDF or DOCX library could not be downloaded.
 * - `timed_out`: the read did not finish within its time limit.
 * - `broken_file`: the library ran and could not read this file.
 */
export type CvReadFailure = 'reader_not_loaded' | 'timed_out' | 'broken_file';

/**
 * Whether Send may read a CV once more after a read that gave no text. A second read can only help
 * when the file was not the problem, and a CV gets one, so it is read at most twice. `failure` is
 * undefined for a read that worked.
 */
export function shouldReadCvAgain(failure: CvReadFailure | undefined, alreadyReadAgain: boolean): boolean {
  return (failure === 'reader_not_loaded' || failure === 'timed_out') && !alreadyReadAgain;
}
