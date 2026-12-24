'use client';

import { Button as AnimateButton } from '@animate-ui/react/primitives/buttons/button';
import Link from 'next/link';
import { HEADER_ACTION } from '@/components/dashboard/overview/list-classes';
import { buttonVariants } from '@/components/ui/button';
import { CardAction } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

/**
 * The "Show all" of an overview list: a ghost button in the card header. `subject` is read out
 * after it, so a screen reader can tell the links of the page apart.
 */
export function ShowAllLink({ href, subject }: { href: string; subject: string }) {
  return (
    // Animate UI's press scale, as on the other buttons. `transition-colors` replaces the variant's
    // `transition-all`, which would also ease the transform Motion is already animating.
    <AnimateButton asChild>
      <Link href={href} className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }), 'transition-colors')}>
        Show all<span className="sr-only"> {subject}</span>
      </Link>
    </AnimateButton>
  );
}

/** `ShowAllLink` while its card loads. */
export function ShowAllSkeleton({ className }: { className?: string }) {
  return (
    <CardAction className={cn(HEADER_ACTION, className)}>
      <Skeleton className="h-7 w-24 rounded-4xl" />
    </CardAction>
  );
}
