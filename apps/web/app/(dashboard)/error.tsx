'use client';

import type { ErrorInfo } from 'next/error';
import { PageLoadFailed } from '@/components/page-load-failed';

/**
 * A dashboard page that couldn't be loaded. It takes the page's place inside this group's layout,
 * so the sidebar stays. It can't catch an error in that layout itself: app/error.tsx does
 * (node_modules/next/dist/docs/app/api-reference/file-conventions/error.md).
 */
export default function DashboardError({ retry }: ErrorInfo) {
  return <PageLoadFailed retry={retry} />;
}
