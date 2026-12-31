'use client';

import { usePathname } from 'next/navigation';
import { MailWarningIcon } from 'lucide-react';
import { ResendVerificationButton } from '@/components/auth/resend-verification-button';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';

/**
 * Shown at the top of every dashboard page until the user opens the link
 * emailed at sign-up, except on "Add company", which says so itself: creating a
 * company is the one thing that needs a verified email
 * (components/company-creation-refused.tsx).
 * The button sits in the description rather than in shadcn's `AlertAction`,
 * which is absolutely positioned and would cover the text on a phone.
 */
export function VerifyEmailReminder({ email }: { email: string }) {
  if (usePathname() === '/companies/new') {
    return null;
  }
  return (
    <Alert>
      <MailWarningIcon />
      <AlertTitle>Confirm your email address</AlertTitle>
      <AlertDescription className="flex flex-col gap-3">
        <span>
          We sent a link to <span className="font-medium text-foreground">{email}</span>. Open it to
          confirm the address is yours. Can&apos;t find it?
        </span>
        <ResendVerificationButton />
      </AlertDescription>
    </Alert>
  );
}
