'use client';

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { JobStage } from '@/lib/dal';
import type { CandidateRow } from './data-table-features';

/**
 * Narrows the candidates table to one stage, by its position; `undefined` is every stage. A Select
 * rather than the jobs list's ToggleGroup: six stages plus "All" would wrap.
 */
export function StageFilter({
  rows,
  stages,
  value,
  onChange,
}: {
  /** Every candidate, unfiltered: the counts are per stage. */
  rows: CandidateRow[];
  stages: JobStage[];
  value: number | undefined;
  onChange: (position: number | undefined) => void;
}) {
  // Base UI's Select shows an item's label only when it knows the items (`items`).
  const items = [
    { value: 'all', label: `All stages (${rows.length})` },
    ...[...stages]
      .sort((a, b) => a.position - b.position)
      .map((stage) => ({
        value: String(stage.position),
        label: `${stage.name} (${rows.filter((row) => row.stage.position === stage.position).length})`,
      })),
  ];

  return (
    <Select
      items={items}
      value={value === undefined ? 'all' : String(value)}
      onValueChange={(next) => onChange(next && next !== 'all' ? Number(next) : undefined)}
    >
      <SelectTrigger aria-label="Filter by stage">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
