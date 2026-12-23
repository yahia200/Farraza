import Link from 'next/link';
import { buttonVariants } from '@/components/ui/button';
import { CardAction } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';

/**
 * The "Show all" of an overview list: a ghost button in the card header. `subject` is read out
 * after it, so a screen reader can tell the links of the page apart.
 */
export function ShowAllLink({ href, subject }: { href: string; subject: string }) {
  return (
    <Link href={href} className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
      Show all<span className="sr-only"> {subject}</span>
    </Link>
  );
}

/** `ShowAllLink` while its card loads. */
export function ShowAllSkeleton() {
  return (
    <CardAction>
      <Skeleton className="h-7 w-24 rounded-4xl" />
    </CardAction>
  );
}
