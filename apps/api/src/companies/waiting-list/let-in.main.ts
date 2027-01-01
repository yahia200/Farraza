import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { MailModule } from '@nestjs/mail';
import { validateEnv } from '../../config/env.schema.js';
import { mailOptions } from '../../mail/mail.options.js';
import { PrismaModule } from '../../prisma/prisma.module.js';
import { LET_IN_USAGE, parseLetInArgs } from './let-in.args.js';
import { LetInService } from './let-in.service.js';
import { WaitingListRepository, type WaitingListPerson } from './waiting-list.repository.js';

/**
 * Lets the next people in from the Waiting list: each gets a reserved place and an email. Run it by
 * hand, from `apps/api`, after `pnpm build`:
 *
 *   pnpm --filter api let-in -- --dry-run 5   # only lists them: changes and sends nothing
 *   pnpm --filter api let-in -- 5             # lets in the 5 who wait longest
 *   pnpm --filter api let-in -- 0             # only sends the emails that failed before
 *
 * It needs the same environment as the API (`.env`, validated by `validateEnv`). Against production:
 * docs/deploy.md, "Letting people in from the Waiting list". Never started by the API or a schedule.
 * It ends with exit code 1 when an email failed, the run broke off or the arguments were wrong. See
 * `LetInService` for the rules.
 */
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    PrismaModule,
    MailModule.forRootAsync({ inject: [ConfigService], useFactory: mailOptions }),
  ],
  providers: [LetInService, WaitingListRepository],
})
class LetInCommandModule {}

const line = ({ email, joinedAt }: WaitingListPerson) => `  ${email} (joined ${joinedAt.toISOString().slice(0, 10)})`;
const list = (title: string, people: WaitingListPerson[]) => [`${title}: ${people.length}`, ...people.map(line)];

/** Where this run works, so that a wrong environment shows in the dry run. Without passwords. */
function target(config: ConfigService, link: string): string[] {
  const { host, pathname } = new URL(config.getOrThrow<string>('DATABASE_URL'));
  const smtpUrl = config.get<string>('SMTP_URL');
  return [
    `Database: ${host}${pathname}`,
    `Emails: ${smtpUrl ? `sent through ${new URL(smtpUrl).host}` : 'NOT SENT, only printed here (SMTP_URL is not set)'}`,
    `Link in the email: ${link}`,
  ];
}

async function main() {
  const args = parseLetInArgs(process.argv.slice(2));
  if (!args) {
    console.error(LET_IN_USAGE);
    process.exitCode = 1;
    return;
  }
  // A standalone application context: the DI container without an HTTP server
  // (node_modules/@nestjs/core/nest-factory.d.ts, createApplicationContext).
  const app = await NestFactory.createApplicationContext(LetInCommandModule);
  try {
    const service = app.get(LetInService);
    console.log(target(app.get(ConfigService), service.link).join('\n'));
    if (args.dryRun) {
      const { emailsDue, next } = await service.plan(args.count);
      console.log(
        [
          'Dry run: nothing was changed or sent.',
          ...list('Let in earlier, email still to send', emailsDue),
          ...list('Would be let in', next),
        ].join('\n'),
      );
      return;
    }
    const { letIn, sent, failed } = await service.run(args.count);
    console.log([`Let in: ${letIn}`, `Emails sent: ${sent}`, `Emails failed: ${failed.length}`].join('\n'));
    if (failed.length > 0) {
      console.log(
        [
          ...failed.map(({ email, reason }) => `  ${email}: ${reason}`),
          'Their places are reserved. The next run sends these emails first; run it with 0 to let in nobody else.',
        ].join('\n'),
      );
      process.exitCode = 1;
    }
  } catch (error) {
    if (!args.dryRun) {
      console.error('The run broke off. Whoever was let in keeps their place. The next run sends the emails still due first; run it with 0 to let in nobody else.');
    }
    throw error;
  } finally {
    await app.close();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
