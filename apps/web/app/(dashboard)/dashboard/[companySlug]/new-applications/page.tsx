import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeftIcon } from 'lucide-react';
import { CompanyPage, PageTitle } from '@/components/dashboard/company-page';
import { AllNewApplications, AllNewApplicationsSkeleton } from '@/components/dashboard/overview/all-new-applications';
import { RefreshWhenShownAgain } from '@/components/dashboard/overview/refresh-when-shown-again';
import { getNewApplications, type MyCompany } from '@/lib/dal';

export const metadata: Metadata = { title: 'New applications · Farraza' };

/** "Show all" of the overview's New applications. The API applies the role's rules. */
export default function NewApplicationsPage({ params }: PageProps<'/dashboard/[companySlug]/new-applications'>) {
  return (
    <CompanyPage params={params} fallback={<AllNewApplicationsSkeleton />}>
      {(company) => <Applications company={company} />}
    </CompanyPage>
  );
}

async function Applications({ company }: { company: MyCompany }) {
  const firstPage = await getNewApplications(company.slug);
  return (
    <>
      <AllNewApplications
        title={
          <div className="space-y-1">
            <Link
              href={`/dashboard/${company.slug}`}
              className="inline-flex items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-foreground"
            >
              <ArrowLeftIcon className="size-3" />
              Overview
            </Link>
            <PageTitle title="New applications" />
          </div>
        }
        companySlug={company.slug}
        firstPage={firstPage}
      />
      <RefreshWhenShownAgain payload={firstPage.items} />
    </>
  );
}
