/**
 * Fails when contract.json or contract.d.ts is not what contract.prisma gives. Part of `pnpm check`.
 * `--output-path` writes only those two files, somewhere else (`prisma contract emit --help`).
 */
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { API_DIR, prisma } from '../../../scripts/local-db.mjs';

const fresh = mkdtempSync(join(tmpdir(), 'farraza-contract-'));
const read = (/** @type {string} */ folder, /** @type {string} */ file) => readFileSync(join(folder, file), 'utf8').replaceAll('\r\n', '\n');
try {
  await prisma(['contract', 'emit', '--output-path', fresh]);
  const outdated = ['contract.json', 'contract.d.ts'].filter((file) => read(fresh, file) !== read(join(API_DIR, 'src/prisma'), file));
  if (outdated.length) {
    console.error(`${outdated.join(' and ')} in apps/api/src/prisma don't match contract.prisma. Run \`pnpm --filter api exec prisma contract emit\` and commit the result.`);
    process.exitCode = 1;
  }
} finally {
  rmSync(fresh, { recursive: true, force: true });
}
