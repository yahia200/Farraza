import Link from 'next/link';
import { Building2Icon, HourglassIcon, MailWarningIcon } from 'lucide-react';
import { Fade } from '@animate-ui/react/primitives/effects/fade';
import { COMPANY_CREATION_REFUSALS, type CompanyCreation, type CompanyCreationRefusal } from '@repo/shared';
import { ResendVerificationButton } from '@/components/auth/resend-verification-button';
import { JoinWaitingListButton } from '@/components/join-waiting-list-button';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/** What a screen that creates a company needs to know. `refusal` is null when the user may create one. */
export interface CompanyCreationProps extends CompanyCreation {
  /** The user's own address. */
  email: string;
  /** Where to write to Farraza: `contactEmail()`, which only the server can read. */
  contact: string;
}

type CompanyCreationRefusedProps = CompanyCreationProps & { refusal: CompanyCreationRefusal };

/**
 * In place of the form that creates a company, on onboarding and "Add company": why the user can't
 * create one, and what they can do about it. One `case` for each reason in `COMPANY_CREATION_REFUSALS`.
 */
export function CompanyCreationRefused(props: CompanyCreationRefusedProps) {
  // The key makes the panel that comes after joining the waiting list fade in too.
  return <Fade key={`${props.refusal} ${props.onWaitingList}`}>{panelFor(props)}</Fade>;
}

function panelFor({ refusal, onWaitingList, email, contact }: CompanyCreationRefusedProps): React.ReactElement {
  switch (refusal) {
    case 'email_not_verified':
      return (
        <Alert>
          <MailWarningIcon />
          <AlertTitle>Verify your email first</AlertTitle>
          {/* The button is in the description for the reason given in verify-email-reminder.tsx. */}
          <AlertDescription className="flex flex-col gap-3">
            <span>
              We sent a link to <span className="font-medium text-foreground">{email}</span>. Open it, then reload this
              page. Can&apos;t find it?
            </span>
            <ResendVerificationButton />
          </AlertDescription>
        </Alert>
      );
    case 'already_owner':
      return (
        <Alert>
          <Building2Icon />
          <AlertTitle>{COMPANY_CREATION_REFUSALS.already_owner}</AlertTitle>
          {/* Not in an AlertDescription, which underlines every link in it, also one that looks like a button. */}
          <div className="mt-2">
            <Link href="/dashboard" className={cn(buttonVariants({ variant: 'outline', size: 'sm' }))}>
              Back to your dashboard
            </Link>
          </div>
        </Alert>
      );
    case 'beta_full':
      return onWaitingList ? (
        <Alert>
          <HourglassIcon />
          <AlertTitle>You&apos;re on the waiting list.</AlertTitle>
          <AlertDescription>We&apos;ll email you when it&apos;s your turn.</AlertDescription>
        </Alert>
      ) : (
        <Alert>
          <HourglassIcon />
          <AlertTitle>The beta is full</AlertTitle>
          <AlertDescription className="flex flex-col gap-3">
            <span>
              We can&apos;t add new companies right now. Questions? Write to{' '}
              <a href={`mailto:${contact}`}>{contact}</a>.
            </span>
            <JoinWaitingListButton />
          </AlertDescription>
        </Alert>
      );
  }
}
