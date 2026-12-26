import { beforeEach, describe, expect, it, vi } from 'vitest';
import { run, runAsync } from '../../../scripts/local-db.mjs';
import { startMissingContainers } from './containers.ts';

// Nothing here may reach the real Docker.
vi.mock('../../../scripts/local-db.mjs', async (original) => ({ ...(await original<object>()), container: () => 'fake-db', run: vi.fn(), runAsync: vi.fn() }));
vi.mock('./shared-folder.ts', () => ({ sharedFolder: () => 'D:/Farraza/.e2e' }));

/** The ports that a container answers on before the run. */
let published: number[];
let upFails: boolean;
/** `up db mailpit`, `stop db mailpit`: what Compose was asked to do, with the services named. */
let asked: string[];

beforeEach(() => {
  [published, upFails, asked] = [[], false, []];
  vi.stubGlobal('fetch', vi.fn(async () => new Response()));
  vi.mocked(run).mockImplementation(() => {
    throw new Error('A blocking call.');
  });
  vi.mocked(runAsync).mockImplementation(async (_program, args) => {
    if (args[0] === 'ps') return published.some((port) => args.includes(`publish=${port}`)) ? 'an-id\n' : '';
    if (args[0] !== 'compose') return '';
    const [action, ...rest] = args.slice(args.indexOf('--project-name') + 2);
    asked.push([action, ...rest.filter((arg) => !arg.startsWith('--'))].join(' '));
    if (action === 'up' && upFails) throw new Error('mailpit did not start');
    return '';
  });
});

describe('startMissingContainers', () => {
  it('starts what is missing, and stops only that', async () => {
    published = [5432, 9000];
    const stop = await startMissingContainers();
    expect(asked).toEqual(['up mailpit']);
    await stop();
    expect(asked).toEqual(['up mailpit', 'stop mailpit']);
  });

  it('leaves everything alone when nothing is missing', async () => {
    published = [5432, 9000, 8025];
    await (await startMissingContainers())();
    expect(asked).toEqual([]);
  });

  it('stops the ones that did start when another one fails', async () => {
    published = [9000];
    upFails = true;
    await expect(startMissingContainers()).rejects.toThrow('mailpit did not start');
    expect(asked).toEqual(['up db mailpit', 'stop db mailpit']);
  });
});
