/**
 * What `pnpm e2e --release` adds to a run: a database upgraded from `main`'s contract, with the old data
 * of a kept copy in it, and the record that `pnpm e2e --status` reads. Copies and record are in `.e2e/`
 * of the main checkout, so every worktree finds them.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { API_DIR, ROOT, run, runAsync } from '../../../scripts/local-db.mjs';
import { applyContract, dumpDatabase, recreateEmptyDatabase, restoreDatabase, upgradeDatabase } from './databases.ts';
import { currentFiles, type CheckoutFiles } from './fingerprint.ts';
import { NEXT_OLD_COMPANY_FILE } from './old-company.ts';
import { sharedFolder } from './shared-folder.ts';

const CONTRACT_DIR = 'apps/api/src/prisma';
/** Ignored by Git, and `prisma/config` can be imported from it. */
const MAIN_CONTRACT_DIR = join(API_DIR, 'node_modules/.e2e-upgrade');

/** Names one version of the schema. */
const storageHashOf = (contractJson: string) => (JSON.parse(contractJson) as { storage: { storageHash: string } }).storage.storageHash;

const copyFolder = (storageHash: string) => join(sharedFolder(), 'copies', storageHash);

/**
 * Builds the database as `main` has it, then upgrades it to this checkout's contract. Returns the
 * file of the old Company in it, or null when no old data was there to upgrade.
 */
export async function prepareUpgradedDatabase(name: string): Promise<string | null> {
  const main = await readMainContract();
  const copy = copyFolder(main.storageHash);
  const hasCopy = existsSync(copy);
  if (hasCopy) {
    console.log(`  main's schema, with the old data of a kept copy: ${copy}`);
    await restoreDatabase(name, readFileSync(join(copy, 'database.sql'), 'utf8'));
  } else {
    console.log(`  main's schema, empty: no copy of it was kept (${main.storageHash})`);
    await recreateEmptyDatabase(name);
    await applyContract(name, main.configFile);
  }
  await upgradeDatabase(name);
  return hasCopy ? join(copy, 'old-company.json') : null;
}

/** From `origin/main` after a fetch: the local `main` can be behind. */
async function readMainContract(): Promise<{ storageHash: string; configFile: string }> {
  // Nobody may be there to type a password.
  await runAsync('git', ['fetch', '--quiet', 'origin', 'main'], { cwd: ROOT, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } });
  rmSync(MAIN_CONTRACT_DIR, { recursive: true, force: true });
  mkdirSync(MAIN_CONTRACT_DIR, { recursive: true });
  for (const file of ['contract.prisma', 'contract.json', 'contract.d.ts']) {
    writeFileSync(join(MAIN_CONTRACT_DIR, file), run('git', ['show', `origin/main:${CONTRACT_DIR}/${file}`], { cwd: ROOT }));
  }
  // `db update --to <hash>` can't do this: it only knows contracts that a migration ends at.
  const configFile = join(MAIN_CONTRACT_DIR, 'prisma.config.ts');
  writeFileSync(
    configFile,
    `import { definePrismaConfig } from 'prisma/config';
import { defineConfig as ormConfig } from '@prisma/orm-postgres/config';

export default definePrismaConfig({ orm: ormConfig({ contract: './contract.prisma' }) });
`,
  );
  return { storageHash: storageHashOf(readFileSync(join(MAIN_CONTRACT_DIR, 'contract.json'), 'utf8')), configFile };
}

/** Keeps the database of a green full run for a later release run. One per schema: it replaces the last one. */
export async function keepCopy(database: string): Promise<string> {
  const copy = copyFolder(storageHashOf(readFileSync(join(ROOT, CONTRACT_DIR, 'contract.json'), 'utf8')));
  // Written beside it first, so a run that is stopped halfway leaves no half copy.
  const unfinished = `${copy}.unfinished`;
  rmSync(unfinished, { recursive: true, force: true });
  mkdirSync(unfinished, { recursive: true });
  writeFileSync(join(unfinished, 'database.sql'), await dumpDatabase(database));
  copyFileSync(NEXT_OLD_COMPANY_FILE, join(unfinished, 'old-company.json'));
  rmSync(copy, { recursive: true, force: true });
  renameSync(unfinished, copy);
  return copy;
}

interface ReleaseRecord {
  fingerprint: string;
  commit: string;
  passedAt: string;
  withOldData: boolean;
}

const recordFile = () => join(sharedFolder(), 'release.json');

/** `before` is what `currentFiles` said when the run started. Returns why nothing was recorded, or null. */
export function recordRelease(before: CheckoutFiles, withOldData: boolean): string | null {
  const now = currentFiles();
  if (before.uncommitted.length || now.uncommitted.length) return 'there are uncommitted changes';
  if (now.fingerprint !== before.fingerprint) return 'the files changed during the run';
  const commit = run('git', ['rev-parse', 'HEAD'], { cwd: ROOT }).trim();
  const record: ReleaseRecord = { fingerprint: now.fingerprint, commit, passedAt: new Date().toISOString(), withOldData };
  writeFileSync(recordFile(), JSON.stringify(record, null, 2));
  return null;
}

/** Says whether the current files are the ones that last passed a release run. */
export function releaseStatus(): { passed: boolean; message: string } {
  if (!existsSync(recordFile())) return { passed: false, message: 'No release run has passed on this computer yet. Run `pnpm e2e --release`.' };
  const record = JSON.parse(readFileSync(recordFile(), 'utf8')) as ReleaseRecord;
  const last = `the release run of ${record.passedAt}, at commit ${record.commit.slice(0, 7)}`;
  const { fingerprint, uncommitted } = currentFiles();
  if (fingerprint !== record.fingerprint) {
    return { passed: false, message: `These files have not passed a release run. The last one that passed was ${last}. Run \`pnpm e2e --release\`.` };
  }
  if (uncommitted.length) {
    return { passed: false, message: `The last commit passed ${last}, but these changes are not in it:\n${uncommitted.map((file) => `  ${file}`).join('\n')}` };
  }
  return { passed: true, message: `These files passed ${last}.${record.withOldData ? '' : ' It upgraded an empty database: no old data was tested.'}` };
}
