import Link from 'next/link';
import { Building2Icon, MailWarningIcon } from 'lucide-react';
import { Fade } from '@animate-ui/react/primitives/effects/fade';
import { COMPANY_CREATION_REFUSALS, type CompanyCreationRefusal } from '@repo/shared';
import { ResendVerificationButton } from '@/components/auth/resend-verification-button';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { buttonVariants } from '@/components/ui/button';

/**
 * In place of the form that creates a company, on onboarding and "Add company": why the user can't
 * create one, and what they can do about it. One `case` for each reason in `COMPANY_CREATION_REFUSALS`.
 */
export function CompanyCreationRefused({ refusal, email }: { refusal: CompanyCreationRefusal; email: string }) {
  return <Fade>{panelFor(refusal, email)}</Fade>;
}

function panelFor(refusal: CompanyCreationRefusal, email: string): React.ReactElement {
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
            <Link href="/dashboard" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
              Back to your dashboard
            </Link>
          </div>
        </Alert>
      );
  }
}
