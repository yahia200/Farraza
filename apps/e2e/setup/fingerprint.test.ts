import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { run } from '../../../scripts/local-db.mjs';
import { currentFiles } from './fingerprint.ts';

let checkout: string;

const git = (...args: string[]) =>
  run('git', ['-c', 'user.name=E2E', '-c', 'user.email=e2e@example.test', '-c', 'commit.gpgsign=false', ...args], { cwd: checkout }).trim();

function write(file: string, text: string): void {
  mkdirSync(dirname(join(checkout, file)), { recursive: true });
  writeFileSync(join(checkout, file), text);
}

function commit(file: string, text: string): void {
  write(file, text);
  git('add', '--all');
  git('commit', '--message', `change ${file}`);
}

const fingerprint = () => currentFiles(checkout).fingerprint;

beforeEach(() => {
  checkout = mkdtempSync(join(tmpdir(), 'e2e-fingerprint-'));
  git('init', '--initial-branch', 'staging');
  commit('apps/api/src/main.ts', 'one\n');
});

afterEach(() => rmSync(checkout, { recursive: true, force: true }));

describe('the fingerprint of the tested files', () => {
  it('stays the same after a merge commit with the same files', () => {
    git('switch', '--create', 'main');
    git('switch', 'staging');
    commit('apps/api/src/main.ts', 'two\n');
    const tested = fingerprint();
    git('switch', 'main');
    git('merge', '--no-ff', '--no-edit', 'staging');
    expect(fingerprint()).toBe(tested);
  });

  it.each(['README.md', 'apps/api/prisma-8.md', 'docs/plan.html', '.scratch/notes.txt', '.trail/map.json', '.claude/settings.json'])(
    'stays the same after a change to %s',
    (file) => {
      const tested = fingerprint();
      commit(file, 'new\n');
      expect(fingerprint()).toBe(tested);
    },
  );

  it.each(['apps/api/src/main.ts', 'apps/web/docs/page.tsx', 'pnpm-lock.yaml'])('differs after a change to %s', (file) => {
    const tested = fingerprint();
    commit(file, 'new\n');
    expect(fingerprint()).not.toBe(tested);
  });

  it('differs after a file is removed', () => {
    commit('apps/api/src/extra.ts', 'extra\n');
    const tested = fingerprint();
    git('rm', '--quiet', 'apps/api/src/extra.ts');
    git('commit', '--message', 'remove');
    expect(fingerprint()).not.toBe(tested);
  });
});

describe('uncommitted changes', () => {
  it('names changed, staged and new files that count', () => {
    write('apps/api/src/main.ts', 'changed\n');
    write('apps/api/src/new file é.ts', 'new\n');
    write('apps/api/src/staged.ts', 'staged\n');
    git('add', 'apps/api/src/staged.ts');
    expect(currentFiles(checkout).uncommitted.sort()).toEqual(['apps/api/src/main.ts', 'apps/api/src/new file é.ts', 'apps/api/src/staged.ts']);
  });

  it('leaves out ignored files and files that do not count', () => {
    commit('.gitignore', 'dist\n');
    write('dist/main.js', 'built\n');
    write('docs/draft.md', 'draft\n');
    expect(currentFiles(checkout).uncommitted).toEqual([]);
  });

  it('leaves out a file that differs in its line endings only', () => {
    git('config', 'core.autocrlf', 'true');
    write('apps/api/src/main.ts', 'one\r\n');
    expect(currentFiles(checkout).uncommitted).toEqual([]);
  });
});
