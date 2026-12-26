/** The E2E skill has a line for each tag of the tests, so that a reader can choose the areas of a change. */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { ROOT } from '../../../scripts/local-db.mjs';

const TESTS = join(ROOT, 'apps/e2e/tests');
const tagsIn = (text: string, pattern: RegExp) => [...text.matchAll(pattern)].map(([, tag]) => tag!);

test('the skill describes exactly the tags that the tests have', () => {
  const specs = readdirSync(TESTS).filter((file) => file.endsWith('.spec.ts'));
  const used = specs.flatMap((file) => tagsIn(readFileSync(join(TESTS, file), 'utf8'), /\btag: '(@[\w-]+)'/g));
  const described = tagsIn(readFileSync(join(ROOT, '.claude/skills/e2e/SKILL.md'), 'utf8'), /^ *- `(@[\w-]+)`: /gm);
  expect(described.sort()).toEqual([...new Set(used)].sort());
});
