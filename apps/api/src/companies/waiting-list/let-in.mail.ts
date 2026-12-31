import { Injectable } from '@nestjs/common';
import type { Mailable } from '@nestjs/mail';

/** Tells someone that a place is reserved for them: `src/mail/templates/let-in.html` with the link. */
@Injectable()
export class LetInMail implements Mailable<{ url: string }> {
  render({ url }: { url: string }) {
    return {
      subject: 'Your place in Farraza is ready',
      template: 'let-in',
      context: { url },
    };
  }
}
