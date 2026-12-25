'use client';

import type { ErrorInfo } from 'next/error';
import { PageLoadFailed } from '@/components/page-load-failed';

/**
 * Any failed read that no closer error page catches: the dashboard's own frame (its layout reads
 * the account and the companies), and the public, sign-in, onboarding and file viewer pages.
 *
 * Not global-error.tsx: that one replaces the root layout, which reads no data, and would have to
 * bring its own <html>, styles and theme
 * (node_modules/next/dist/docs/app/api-reference/file-conventions/error.md, "Global Error").
 */
export default function RootError({ retry }: ErrorInfo) {
  return (
    <main className="flex min-h-svh items-center justify-center px-4 py-8">
      <div className="w-full max-w-lg">
        <PageLoadFailed retry={retry} />
      </div>
    </main>
  );
}
