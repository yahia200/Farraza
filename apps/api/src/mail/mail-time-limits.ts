import type { SmtpTransportOptions } from '@nestjs/mail';

/**
 * How long one attempt may wait for the mail server. The library's own limits
 * are 30 seconds to connect, 30 to be greeted and a minute per command, for each
 * of its three attempts, so a server that never answers held a sign-up for about
 * 90 seconds (audit finding A-34).
 *
 * `data` is longer because servers run their spam filters before they accept a
 * message, and an attempt given up there may still be delivered.
 *
 * Docs: `timeouts` in
 * node_modules/@nestjs/mail/dist/interfaces/smtp-transport-options.interface.d.ts
 */
export const SMTP_TIMEOUTS: SmtpTransportOptions['timeouts'] = {
  connect: '3s',
  greeting: '3s',
  command: '3s',
  data: '10s',
};

const SEND_LIMIT_MS = 10_000;

/**
 * The limit on one whole send: every attempt and the waits between them. Pass it
 * as `signal` to every `mailer.send()`. A send that runs out rejects with a
 * `TimeoutError` and is not tried again.
 *
 * Docs: `signal` in
 * node_modules/@nestjs/mail/dist/interfaces/mail-send.interface.d.ts
 */
export function mailSendLimit(): AbortSignal {
  return AbortSignal.timeout(SEND_LIMIT_MS);
}
