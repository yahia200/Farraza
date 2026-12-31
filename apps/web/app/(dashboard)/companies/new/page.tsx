import { Suspense } from 'react';
import type { Metadata } from 'next';
import { AddCompanyWizard } from '@/components/dashboard/add-company-wizard';
import { FormSkeleton, SkeletonGroup } from '@/components/dashboard/skeletons';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { contactEmail } from '@/lib/contact';
import { getCompanyCreation, getCurrentUser } from '@/lib/dal';

export const metadata: Metadata = { title: 'Add company · Farraza' };

/**
 * /companies/new, not /dashboard/new: under /dashboard, "new" would be read as
 * a company slug, and a company named "New" really gets the slug "new".
 * Inside the (dashboard) group, so it keeps the sidebar.
 */
export default function AddCompanyPage() {
  return (
    <div className="flex flex-1 items-center justify-center pb-8">
      <Suspense fallback={<AddCompanySkeleton />}>
        <AddCompany />
      </Suspense>
    </div>
  );
}

async function AddCompany() {
  const [{ email }, { refusal, onWaitingList }] = await Promise.all([getCurrentUser(), getCompanyCreation()]);
  return (
    <AddCompanyWizard refusal={refusal} onWaitingList={onWaitingList} email={email} contact={contactEmail()} />
  );
}

/** Step 1: the step, the title and its note, then one field and its button. */
function AddCompanySkeleton() {
  return (
    <SkeletonGroup label="Loading" className="w-full max-w-md">
      <Card aria-hidden="true">
        <CardHeader>
          <Skeleton className="h-5 w-20" />
          <Skeleton className="h-6 w-36" />
          <Skeleton className="h-5 w-40" />
        </CardHeader>
        <CardContent>
          <FormSkeleton fields={1} className="*:last:self-end" />
        </CardContent>
      </Card>
    </SkeletonGroup>
  );
}
