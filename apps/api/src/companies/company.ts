import type { LogoSource } from '@repo/shared';

export type MemberRole = 'owner' | 'admin' | 'recruiter' | 'interviewer';

export interface Company {
  id: string;
  name: string;
  slug: string;
  /** The pasted link, or the built address of the uploaded image (`companyLogo` in `@repo/shared`). */
  logoUrl: string | null;
  logoSource: LogoSource | null;
  brandColor: string | null;
}

export interface CompanyWithRole extends Company {
  role: MemberRole;
}

export interface Membership {
  userId: string;
  role: MemberRole;
  company: Company;
}

/** The signed-in Member's own membership, as CompanyMemberGuard puts it on the request. */
export interface CallerMembership extends Membership {
  /** The membership's id: whose views count. */
  id: string;
  /** Every Application submitted before this counts as seen: the join date, until "mark all as seen" moves it. */
  applicationsSeenBefore: Date;
}

export interface Member {
  userId: string;
  name: string;
  email: string;
  role: MemberRole;
  joinedAt: Date;
}

/** What the logo route reads of multer's file (memory storage): the bytes and how many. */
export interface UploadedLogo {
  buffer: Buffer;
  size: number;
}
