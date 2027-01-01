'use client';

import { BriefcaseBusinessIcon } from 'lucide-react';
import { Fade } from '@animate-ui/react/primitives/effects/fade';
import { NewJobDialog } from '@/components/dashboard/jobs/new-job-dialog';
import { Card, CardContent } from '@/components/ui/card';
import { Empty, EmptyContent, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';

/**
 * Stands where New applications would while the company has no Job at all. A Member who manages Jobs
 * gets New job here too, besides the one beside the company name. Both can be on the page: a closed
 * dialog has no fields in it, so their ids never appear twice.
 */
export function NoJobs({ companySlug, canManage }: { companySlug: string; canManage: boolean }) {
  return (
    <Fade>
      <Card>
        <CardContent>
          <Empty className="p-4">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <BriefcaseBusinessIcon />
              </EmptyMedia>
              <EmptyTitle>
                <h2>{canManage ? 'Create your first job' : 'No jobs yet'}</h2>
              </EmptyTitle>
            </EmptyHeader>
            {canManage && (
              <EmptyContent>
                <NewJobDialog companySlug={companySlug} />
              </EmptyContent>
            )}
          </Empty>
        </CardContent>
      </Card>
    </Fade>
  );
}
