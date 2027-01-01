import { join } from 'node:path';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FileTemplateEngine, MailModule } from '@nestjs/mail';
import { Test, type TestingModule } from '@nestjs/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InMemoryWaitingListRepository } from '../../testing/in-memory-waiting-list.repository.js';
import { shortenTimeLimits, SilentMailbox } from '../../testing/silent-mailbox.js';
import { LetInService } from './let-in.service.js';
import { WaitingListRepository } from './waiting-list.repository.js';

// The real service and the real @nestjs/mail module with the app's template, on an in-memory mailbox
// and the in-memory repository. The conditional write and the lock are Postgres's part.

/** A mailbox that refuses some addresses. */
class Mailbox extends SilentMailbox {
  readonly refused = new Set<string>();

  override send(...[message, options]: Parameters<SilentMailbox['send']>) {
    const [to] = message.envelope.to;
    if (this.refused.has(to!)) return Promise.reject(new Error('550 No such mailbox'));
    return super.send(message, options);
  }
}

const address = (userId: string) => `${userId}@example.com`;

let moduleRef: TestingModule;
let list: InMemoryWaitingListRepository;
let mailbox: Mailbox;
let service: LetInService;

beforeEach(async () => {
  vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
  list = new InMemoryWaitingListRepository();
  mailbox = new Mailbox();
  moduleRef = await Test.createTestingModule({
    imports: [
      MailModule.forRoot({
        transport: mailbox,
        templates: new FileTemplateEngine({ dir: join(import.meta.dirname, '../../mail/templates') }),
        from: 'Farraza <accounts@farraza.test>',
        retry: false,
      }),
    ],
    providers: [
      LetInService,
      { provide: WaitingListRepository, useValue: list },
      { provide: ConfigService, useValue: { getOrThrow: () => 'https://farraza.test' } },
    ],
  }).compile();
  await moduleRef.init();
  service = moduleRef.get(LetInService);
});

afterEach(async () => {
  vi.restoreAllMocks();
  await moduleRef.close();
});

/** Joined one hour after the other, in this order. */
async function joined(...userIds: string[]) {
  for (const userId of userIds) {
    await list.join(userId);
    list.now = new Date(list.now.getTime() + 3_600_000);
  }
}
const letIn = () => [...list.rows].filter(([, row]) => row.letInAt).map(([userId]) => userId);
const emailed = () => mailbox.mails.map(({ to }) => to.map((recipient) => recipient.address).join());
const run = (count: number) => service.run(count);

describe('letting people in from the Waiting list', () => {
  it('takes those who wait longest, whatever the order of the rows, and emails each of them', async () => {
    await joined('second', 'third');
    list.now = new Date('2026-12-01T09:00:00Z');
    await joined('first');

    expect(await run(2)).toEqual({ letIn: 2, sent: 2, failed: [] });

    expect(emailed()).toEqual([address('first'), address('second')]);
    expect(letIn().sort()).toEqual(['first', 'second']);

    expect(await run(2)).toEqual({ letIn: 1, sent: 1, failed: [] });
    expect(emailed()).toEqual([address('first'), address('second'), address('third')]);
    expect(await run(2)).toEqual({ letIn: 0, sent: 0, failed: [] });
  });

  it('skips anyone who owns a Company by now', async () => {
    await joined('owner', 'salma', 'omar');
    list.owners.add('owner');

    expect(await run(1)).toEqual({ letIn: 1, sent: 1, failed: [] });

    expect(emailed()).toEqual([address('salma')]);
    expect(letIn()).toEqual(['salma']);
  });

  it('sends one link, to the screen that creates a Company', async () => {
    await joined('salma');

    await run(1);

    const mail = mailbox.assertSent({ to: address('salma') });
    expect(mail.subject).toBe('Your place in Farraza is ready');
    expect(mail.links).toEqual(['https://farraza.test/companies/start']);
  });

  it('lists who would be let in and which emails are due, and changes and sends nothing', async () => {
    await joined('failed', 'salma', 'omar', 'later');
    mailbox.refused.add(address('failed'));
    await run(1);
    mailbox.refused.clear();
    const before = structuredClone(list.rows);

    const plan = await service.plan(2);

    expect(plan.emailsDue.map(({ email }) => email)).toEqual([address('failed')]);
    expect(plan.next.map(({ email }) => email)).toEqual([address('salma'), address('omar')]);
    expect(list.rows).toEqual(before);
    expect(emailed()).toEqual([]);
  });

  it('goes on after a failed email, then sends it again first and beside the number', async () => {
    await joined('salma', 'omar', 'nour');
    mailbox.refused.add(address('salma'));

    expect(await run(2)).toEqual({ letIn: 2, sent: 1, failed: [{ email: address('salma'), reason: '550 No such mailbox' }] });
    // The place is theirs, email or not.
    expect(letIn()).toEqual(['salma', 'omar']);

    mailbox.refused.clear();
    expect(await run(1)).toEqual({ letIn: 1, sent: 2, failed: [] });
    expect(emailed()).toEqual([address('omar'), address('salma'), address('nour')]);
  });

  it('sends only what is due when asked to let in nobody', async () => {
    await joined('salma', 'omar');
    mailbox.refused.add(address('salma'));
    await run(1);
    mailbox.refused.clear();

    expect(await run(0)).toEqual({ letIn: 0, sent: 1, failed: [] });
    expect(letIn()).toEqual(['salma']);
  });

  it('no longer writes to someone who found their place and used it', async () => {
    await joined('salma');
    mailbox.refused.add(address('salma'));
    await run(1);
    mailbox.refused.clear();
    list.owners.add('salma');

    expect(await run(0)).toEqual({ letIn: 0, sent: 0, failed: [] });
  });

  it('gives up on a mail server that never answers', async () => {
    await joined('salma');
    mailbox.silent = true;
    const limits = shortenTimeLimits();

    expect(await run(1)).toMatchObject({ letIn: 1, sent: 0, failed: [{ email: address('salma') }] });
    expect(limits).toHaveBeenCalledWith(10_000);
  });

  it('sends the same message again, not a new one, when the first may have arrived', async () => {
    await joined('salma');
    await run(1);
    // As after a crash between the send and its record.
    list.rows.get('salma')!.emailSentAt = null;

    await run(0);

    const [first, again] = mailbox.mails;
    expect(again!.messageId).toBe(first!.messageId);
  });

  it('emails nobody twice when two runs overlap', async () => {
    await joined('a', 'b', 'c', 'd', 'e');

    const reports = await Promise.all([run(2), run(2)]);

    expect(reports.reduce((sum, report) => sum + report.letIn, 0)).toBe(4);
    expect(letIn()).toEqual(['a', 'b', 'c', 'd']);
    expect(emailed().sort()).toEqual(['a', 'b', 'c', 'd'].map(address));
  });

  it('waits for another run that is writing to the same person, and tries itself when that one failed', async () => {
    await joined('salma');
    mailbox.refused.add(address('salma'));
    await run(1);

    // The first of the two sends fails, and the second one gets through.
    mailbox.refused.clear();
    mailbox.failNext(new Error('421 Try later'));
    const reports = await Promise.all([run(0), run(0)]);

    expect(reports).toEqual([
      { letIn: 0, sent: 0, failed: [{ email: address('salma'), reason: '421 Try later' }] },
      { letIn: 0, sent: 1, failed: [] },
    ]);
    expect(emailed()).toEqual([address('salma')]);
  });

  it('stops at an error that is not about the email', async () => {
    await joined('salma', 'omar');
    vi.spyOn(list, 'sendOnce').mockRejectedValue(new Error('Connection terminated'));

    await expect(run(2)).rejects.toThrow('Connection terminated');
    expect(letIn()).toEqual(['salma']);
  });
});
