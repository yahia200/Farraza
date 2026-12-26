/**
 * For a problem in the audit ledger (.scratch/api-audit/ledger.md) that nobody has fixed yet. The test
 * passes while the app gives today's wrong result, and says so once the problem is gone:
 *
 *   await openFinding('A-37', {
 *     today: () => expect(notes, 'two notes').toHaveCount(2),
 *     fixed: () => expect(notes, 'one note').toHaveCount(1),
 *   });
 *
 * `today` names the exact wrong result, never only "not the right one". Everything that leads to the
 * result stands before the call, so that a broken setup fails the test. Not `test.fail()`: that accepts
 * any failure (https://playwright.dev/docs/test-annotations).
 *
 * When a finding is fixed: replace the call with what `fixed` checks, and move the finding in the ledger.
 */
interface Checks {
  today: () => Promise<void>;
  fixed: () => Promise<void>;
}

/** Why a check doesn't hold, or null when it does. */
async function look(id: string, name: keyof Checks, check: () => Promise<void>): Promise<string | null> {
  try {
    await check();
    return null;
  } catch (error) {
    // Playwright puts `matcherResult` on a failed `expect`, and on nothing else. Any other error, such as
    // a closed page, says nothing about the finding.
    if (error instanceof Error && 'matcherResult' in error) return error.message;
    throw new Error(`The test of ${id} is broken: \`${name}\` didn't end in an assertion.\n\n${String(error)}`, { cause: error });
  }
}

export async function openFinding(id: string, { today, fixed }: Checks): Promise<void> {
  // `fixed` first: while it waits for the right result, the page gets the time to show it.
  const lookAtBoth = async () => ({ notFixed: await look(id, 'fixed', fixed), notToday: await look(id, 'today', today) });
  let { notFixed, notToday } = await lookAtBoth();
  // The page may have gone from one result to the other in between. What it shows now counts.
  if (notFixed === null && notToday === null) ({ notFixed, notToday } = await lookAtBoth());

  if (notFixed !== null && notToday === null) return;
  if (notFixed === null && notToday !== null) {
    throw new Error(`${id} looks fixed: remove \`openFinding\` and update the ledger (.scratch/api-audit/ledger.md).`);
  }
  if (notFixed === null) throw new Error(`The test of ${id} is broken: today's wrong result and the right one hold at the same time.`);
  throw new Error(`The test of ${id} is broken: neither result is seen.\n\nToday's wrong result:\n${notToday}\n\nThe right result:\n${notFixed}`);
}
