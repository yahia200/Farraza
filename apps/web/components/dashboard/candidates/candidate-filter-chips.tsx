'use client';

import type { CandidateFilterChip } from '@repo/shared';
import { Fade } from '@animate-ui/react/primitives/effects/fade';
import { XIcon } from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import { RowHeight } from '@/components/row-height';
import { Button } from '@/components/ui/button';

/**
 * The second line of the Candidates toolbar, only there while a filter is on: how many candidates are
 * left, when some can be hidden, and a chip for each filter, which removes it.
 */
export function CandidateFilterChips({
  count,
  chips,
  onRemove,
  onClear,
}: {
  /** "12 of 48 candidates"; null when the filters can't hide anyone in this view. */
  count: string | null;
  chips: CandidateFilterChip[];
  onRemove: (without: CandidateFilterChip['without']) => void;
  onClear: () => void;
}) {
  return (
    <>
      {/* Always there, so that a screen reader hears each new count. */}
      <p role="status" className="sr-only">
        {count}
      </p>
      <AnimatePresence initial={false}>
        {(count !== null || chips.length > 0) && (
          <Fade key="filters" className="w-full">
            <RowHeight>
              <div className="flex flex-wrap items-center gap-2 py-1 text-sm">
                {count !== null && (
                  <span aria-hidden="true" className="mr-1 text-muted-foreground tabular-nums">
                    {count}
                  </span>
                )}
                {chips.length > 0 && (
                  <>
                    <ul aria-label="Active filters" className="contents">
                      <AnimatePresence initial={false}>
                        {chips.map(({ id, label, value, without }) => (
                          <Fade key={id} asChild>
                            <li className="flex max-w-full min-w-0 items-center gap-1 rounded-full border bg-muted py-0.5 pr-0.5 pl-3">
                              <span className="max-w-60 min-w-0 truncate text-muted-foreground">{label}:</span>
                              <span className="min-w-0 wrap-anywhere">{value}</span>
                              <Button
                                variant="ghost"
                                size="icon-xs"
                                aria-label={`Remove filter: ${label}`}
                                onClick={() => onRemove(without)}
                              >
                                <XIcon />
                              </Button>
                            </li>
                          </Fade>
                        ))}
                      </AnimatePresence>
                    </ul>
                    <Button variant="ghost" size="sm" onClick={onClear}>
                      Clear all
                    </Button>
                  </>
                )}
              </div>
            </RowHeight>
          </Fade>
        )}
      </AnimatePresence>
    </>
  );
}
