export interface LetInArgs {
  /** How many people to let in. 0 only sends the emails that are due. */
  count: number;
  dryRun: boolean;
}

export const LET_IN_USAGE = [
  'Say how many people to let in from the Waiting list, as a whole number:',
  '',
  '  pnpm --filter api let-in -- --dry-run 5   # only lists them: changes and sends nothing',
  '  pnpm --filter api let-in -- 5             # lets in the 5 who wait longest, and emails them',
  '  pnpm --filter api let-in -- 0             # lets in nobody, and sends the emails that failed before',
].join('\n');

/**
 * Null for anything but one whole number and, if wanted, `--dry-run`. An argument it doesn't know is
 * refused and not skipped: a misspelled `--dry-run` would otherwise let people in for real.
 */
export function parseLetInArgs(args: string[]): LetInArgs | null {
  // pnpm hands the `--` in front of a script's arguments on to the script.
  const given = args[0] === '--' ? args.slice(1) : args;
  const numbers = given.filter((arg) => arg !== '--dry-run');
  if (numbers.length !== 1 || !/^\d{1,4}$/.test(numbers[0]!)) return null;
  return { count: Number(numbers[0]), dryRun: given.length > 1 };
}
