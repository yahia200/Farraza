import { AuthenticationRegistry, SessionCookieProvider, type SessionRecord } from '@nestjs/authentication';
import { Injectable } from '@nestjs/common';
import type { User } from '../users/user.js';

declare module '@nestjs/authentication' {
  interface AuthenticationTypes {
    /** What `PrismaSessionStore.getSession` reads along with the session. */
    sessionExtra: { user: User };
  }
}

@Injectable()
export class SessionAuth extends SessionCookieProvider<User> {
  constructor(registry: AuthenticationRegistry) {
    super();
    registry.registerProvider(this);
  }

  /** `null`, which ends the session, when the store found no user for it. */
  validate(session: SessionRecord) {
    return session.extra?.user ?? null;
  }
}
