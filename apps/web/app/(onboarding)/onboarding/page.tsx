import { Suspense } from 'react';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { NotYou } from '@/components/onboarding/not-you';
import { OnboardingChoice } from '@/components/onboarding/onboarding-choice';
import { Spinner } from '@/components/ui/spinner';


import { contactEmail } from '@/lib/contact';
import { getCompanyCreation, getCurrentUser, getMyCompanies } from '@/lib/dal';
import { AuthCard } from '@/components/auth/auth-card';

export const metadata: Metadata = { title: 'Get started · Farraza' };

/** Shown until the user belongs to a company. The session read streams in behind <Suspense>. */
export default function OnboardingPage() {
  return (
    <main className="flex min-h-svh items-center justify-center px-4 py-8">
      <div className="w-full max-w-md">
        <Suspense fallback={<Spinner className="mx-auto size-6" />}>
          <Onboarding />
        </Suspense>
      </div>
    </main>
  );
}

async function Onboarding() {
  const [user, companies, { refusal, onWaitingList }] = await Promise.all([
    getCurrentUser(),
    getMyCompanies(),
    getCompanyCreation(),
  ]);
  if (companies.length > 0) {
    redirect('/dashboard');
  }

  return (
    <AuthCard
      title={`Welcome, ${user.name.split(' ')[0]}!`}
      description="One quick step before you start hiring."
      footer={<NotYou name={user.name} />}
    >
      <OnboardingChoice
        email={user.email}
        refusal={refusal}
        onWaitingList={onWaitingList}
        contact={contactEmail()}
      />
    </AuthCard>
  );
}
