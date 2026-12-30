import {
  InMemoryMailTransport,
  type MailMessage,
  type MailTransportResult,
  type MailTransportSendOptions,
} from '@nestjs/mail';
import { vi } from 'vitest';

/**
 * An InMemoryMailTransport that can stop answering. While `silent`, a send ends
 * only when its signal does, as with SmtpTransport on a server that accepts the
 * connection and says nothing. A send without a time limit never ends.
 */
export class SilentMailbox extends InMemoryMailTransport {
  silent = false;

  override send(message: MailMessage, options?: MailTransportSendOptions): Promise<MailTransportResult> {
    if (!this.silent) {
      return super.send(message);
    }
    return new Promise((_resolve, reject) => {
      const signal = options?.signal;
      signal?.addEventListener('abort', () => reject(signal.reason), { once: true });
    });
  }
}

/**
 * Makes every `AbortSignal.timeout()` run out after 20 ms, so a test need not
 * wait for the real limit. The returned spy tells which limit was asked for.
 */
export function shortenTimeLimits() {
  const timeout = AbortSignal.timeout.bind(AbortSignal);
  return vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => timeout(20));
}
