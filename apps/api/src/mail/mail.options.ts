import { join } from 'node:path';
import type { ConfigService } from '@nestjs/config';
import { FileTemplateEngine, LogMailTransport, SmtpTransport, type MailModuleOptions } from '@nestjs/mail';
import { SMTP_TIMEOUTS } from './mail-time-limits.js';

/**
 * The options of MailModule, for the API (app.module.ts) and the commands that send email.
 *
 * Real email when SMTP_URL is set; otherwise LogMailTransport prints each email (links included) to
 * the log, for development and tests (env.schema.ts refuses to boot in production without SMTP_URL).
 * Bodies are the HTML templates in src/mail/templates (copied to dist by nest-cli.json assets).
 * Docs: node_modules/@nestjs/mail/dist/interfaces/mail-module-options.interface.d.ts,
 * docs/nestjs/auth.md "Verify email addresses".
 */
export function mailOptions(config: ConfigService): MailModuleOptions {
  const smtpUrl = config.get<string>('SMTP_URL');
  return {
    transport: smtpUrl ? new SmtpTransport({ url: smtpUrl, timeouts: SMTP_TIMEOUTS }) : new LogMailTransport(),
    templates: new FileTemplateEngine({ dir: join(import.meta.dirname, 'templates') }),
    from: config.getOrThrow<string>('MAIL_FROM'),
  };
}
