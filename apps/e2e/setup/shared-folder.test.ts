import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, it } from 'vitest';
import { run } from '../../../scripts/local-db.mjs';
import { sharedFolder } from './shared-folder.ts';

it('is one folder in the main checkout for all of its worktrees', () => {
  const folder = realpathSync.native(mkdtempSync(join(tmpdir(), 'e2e-shared-')));
  try {
    const checkout = join(folder, 'main');
    run('git', ['init', checkout]);
    const git = (...args: string[]) => run('git', ['-c', 'user.name=E2E', '-c', 'user.email=e2e@example.test', '-c', 'commit.gpgsign=false', ...args], { cwd: checkout });
    git('commit', '--allow-empty', '--message', 'first');
    git('worktree', 'add', '--detach', join(folder, 'other'));

    for (const place of [checkout, join(folder, 'other')]) expect(resolve(sharedFolder(place))).toBe(join(checkout, '.e2e'));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
