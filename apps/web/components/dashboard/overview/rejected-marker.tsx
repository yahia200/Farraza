'use client';

import { BanIcon } from 'lucide-react';
import { TooltipMarker } from '@/components/dashboard/candidates/tooltip-marker';

/**
 * The marker for an Application a reject Screening rule rejected at submit: the word "Rejected" and
 * the icon of the candidate sheet's "Rejected automatically" alert, named for assistive technology
 * with the count, each rule's reason in a tooltip (`TooltipMarker`). It is a button, so it must never
 * sit inside a link.
 */
export function RejectedMarker({ reasons }: { reasons: string[] }) {
  // The sheet's words for an event whose rules can't be read.
  const shown = reasons.length > 0 ? reasons : ['Their answers matched a screening rule.'];
  return (
    <TooltipMarker
      label={`Rejected: ${shown.length} screening ${shown.length === 1 ? 'rule' : 'rules'}`}
      icon={BanIcon}
      word="Rejected"
      reasons={shown.map((text, key) => ({ key, text }))}
      className="border-destructive/40 bg-destructive/10 text-destructive dark:bg-destructive/20"
    />
  );
}
