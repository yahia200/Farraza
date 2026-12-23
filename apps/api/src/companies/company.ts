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
