import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Mailer } from '@nestjs/mail';
import { mailSendLimit } from '../../mail/mail-time-limits.js';
import { LetInMail } from './let-in.mail.js';
import { WaitingListRepository, type WaitingListPerson } from './waiting-list.repository.js';

export interface LetInPlan {
  /** Let in earlier, but their email failed or a run stopped before it. They come first and don't count. */
  emailsDue: WaitingListPerson[];
  /** Who the next run would let in. */
  next: WaitingListPerson[];
}

export interface LetInReport {
  letIn: number;
  sent: number;
  failed: { email: string; reason: string }[];
}

/**
 * Lets people in from the Waiting list (`.scratch/beta/spec.md`, "Waiting list"). Only the command
 * `let-in.main.ts` calls it.
 *
 * Each person takes three steps, each saved before the next: let in, emailed, recorded as emailed. A
 * run can stop between any two and the next run carries on. At worst someone gets the same email
 * twice, when it stopped after the send and before the record. Nobody who was let in stays without one.
 */
@Injectable()
export class LetInService {
  private readonly logger = new Logger(LetInService.name);
  /** Asks a signed-out person to sign in, then opens the screen (apps/web/app/(dashboard)/companies/start/route.ts). */
  readonly link: string;

  constructor(
    private readonly waitingList: WaitingListRepository,
    private readonly mailer: Mailer,
    config: ConfigService,
  ) {
    this.link = `${config.getOrThrow<string>('APP_URL')}/companies/start`;
  }

  /** What `run` would do now. Changes and sends nothing. */
  async plan(count: number): Promise<LetInPlan> {
    const [emailsDue, next] = await Promise.all([this.waitingList.letInWithoutEmail(), this.waitingList.waiting(count)]);
    return { emailsDue, next };
  }

  /** Sends the emails that are due, then lets in up to `count` people, one after the other. */
  async run(count: number): Promise<LetInReport> {
    const report: LetInReport = { letIn: 0, sent: 0, failed: [] };
    for (const person of await this.waitingList.letInWithoutEmail()) {
      await this.email(person, report);
    }
    while (report.letIn < count) {
      const person = await this.waitingList.letInNext();
      if (!person) break;
      report.letIn += 1;
      // Said at once, because a run that stops halfway prints no report.
      this.logger.log(`Let in ${person.email}`);
      await this.email(person, report);
    }
    return report;
  }

  /** A failed email is in the report and the run goes on. Any other error, such as a lost database, ends it. */
  private async email({ userId, email }: WaitingListPerson, report: LetInReport): Promise<void> {
    const outcome = await this.waitingList.sendOnce(userId, async () => {
      try {
        await this.mailer.send(LetInMail, {
          to: email,
          data: { url: this.link },
          signal: mailSendLimit(),
          // Gives a repeated email the same Message-ID, by which some mail services drop the second
          // one (node_modules/@nestjs/mail/dist/interfaces/mail-send.interface.d.ts).
          idempotencyKey: `let-in:${userId}`,
        });
        return true;
      } catch (error) {
        report.failed.push({ email, reason: error instanceof Error ? error.message : String(error) });
        return false;
      }
    });
    if (outcome === 'sent') {
      report.sent += 1;
      this.logger.log(`Emailed ${email}`);
    }
  }
}
