'use client';

import { BriefcaseBusinessIcon } from 'lucide-react';
import { Fade } from '@animate-ui/react/primitives/effects/fade';
import { Card, CardContent } from '@/components/ui/card';
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';

/**
 * Stands where New applications would while the company has no Job at all. It has no button of its
 * own: a Member who manages Jobs has New job beside the company name.
 */
export function NoJobs({ canManage }: { canManage: boolean }) {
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
          </Empty>
        </CardContent>
      </Card>
    </Fade>
  );
}
