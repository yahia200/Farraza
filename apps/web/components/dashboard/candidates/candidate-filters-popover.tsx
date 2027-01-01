'use client';

import {
  ATTENTION_LABELS,
  attentionReasons,
  emptyAnswerFilter,
  RATING_FILTERS,
  ratingFilterLabel,
  selectFilterOptions,
  withAnswerFilter,
  type AnswerFilter,
  type CandidateFilterJob,
  type CandidateFilters,
} from '@repo/shared';
import { ListFilterIcon } from 'lucide-react';
import { useState, type ReactNode, type Ref } from 'react';
import { DatePicker } from '@/components/date-picker';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverHeader, PopoverTitle, PopoverTrigger } from '@/components/ui/popover';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { PipelineColumn } from '@/lib/dal';

type Update = (change: (current: CandidateFilters) => CandidateFilters) => void;

const RATING_ITEMS = [
  { value: 'any', label: 'Any' },
  ...RATING_FILTERS.map((rating) => ({
    value: String(rating),
    label: ratingFilterLabel(rating),
  })),
];

/**
 * The "Filters" button and every filter but the search. A change applies at once, so the list behind
 * the popover shows it. Same popover as the Highlighted questions picker beside it.
 */
export function CandidateFiltersPopover({
  columns,
  job,
  filters,
  onChange,
  buttonRef,
}: {
  /** The whole pipeline, unfiltered: the Stage totals and the options of a select come from it. */
  columns: PipelineColumn[];
  job: CandidateFilterJob;
  filters: CandidateFilters;
  onChange: Update;
  /** Takes the focus when a chip that had it is gone. */
  buttonRef: Ref<HTMLButtonElement>;
}) {
  return (
    <Popover>
      <PopoverTrigger ref={buttonRef} render={<Button variant="outline" className="h-9" />}>
        <ListFilterIcon data-icon="inline-start" />
        Filters
      </PopoverTrigger>
      <PopoverContent align="end" collisionPadding={16} className="w-80 max-w-[calc(100vw-2rem)]">
        <PopoverHeader>
          <PopoverTitle>Filter candidates</PopoverTitle>
        </PopoverHeader>
        <div className="-mx-1 flex max-h-[min(28rem,calc(var(--available-height)-5rem))] flex-col gap-5 overflow-y-auto overscroll-contain px-1 pb-1">
          <FilterGroup label="Stage">
            {job.stages.map(({ id, name }) => (
              <CheckRow
                key={id}
                checked={filters.stageIds.includes(id)}
                onChange={(checked) =>
                  onChange((current) => ({
                    ...current,
                    stageIds: toggled(current.stageIds, id, checked),
                  }))
                }
              >
                {name}{' '}
                <span className="text-muted-foreground">
                  ({columns.find((column) => column.id === id)?.applications.length ?? 0})
                </span>
              </CheckRow>
            ))}
          </FilterGroup>

          <FilterGroup label="Needs attention">
            {attentionReasons(job).map((reason) => (
              <CheckRow
                key={reason}
                checked={filters.attention.includes(reason)}
                onChange={(checked) =>
                  onChange((current) => ({
                    ...current,
                    attention: toggled(current.attention, reason, checked),
                  }))
                }
              >
                {ATTENTION_LABELS[reason]}
              </CheckRow>
            ))}
          </FilterGroup>

          <FilterGroup label="Rating">
            {/* A Select: five choices side by side don't fit the popover. */}
            <Select
              items={RATING_ITEMS}
              value={filters.rating === null ? 'any' : String(filters.rating)}
              onValueChange={(next) =>
                onChange((current) => ({
                  ...current,
                  rating: RATING_FILTERS.find((rating) => String(rating) === next) ?? null,
                }))
              }
            >
              <SelectTrigger aria-label="Rating" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                {RATING_ITEMS.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FilterGroup>

          {job.questions.map(({ key, label, kind }) => {
            const empty = emptyAnswerFilter(kind);
            if (!empty) return null;
            return (
              <FilterGroup key={key} label={label}>
                <AnswerFilterFields
                  label={label}
                  filter={filters.answers[key] ?? empty}
                  options={
                    empty.kind === 'select' ? selectFilterOptions(columns, key, labelsOf(filters.answers[key])) : []
                  }
                  onChange={(change) =>
                    onChange((current) => withAnswerFilter(current, key, change(current.answers[key] ?? empty)))
                  }
                />
              </FilterGroup>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** The controls for one Highlighted question, by the kind of its answers. */
function AnswerFilterFields({
  label,
  filter,
  options,
  onChange,
}: {
  label: string;
  filter: AnswerFilter;
  /** A select's options. */
  options: string[];
  onChange: (change: (current: AnswerFilter) => AnswerFilter) => void;
}) {
  return (
    <>
      {filter.kind === 'yes_no' &&
        [true, false].map((value) => (
          <CheckRow
            key={String(value)}
            checked={filter.values.includes(value)}
            onChange={(checked) =>
              onChange((current) =>
                current.kind === 'yes_no'
                  ? {
                      ...current,
                      values: toggled(current.values, value, checked),
                    }
                  : current,
              )
            }
          >
            {value ? 'Yes' : 'No'}
          </CheckRow>
        ))}
      {filter.kind === 'select' &&
        options.map((option) => (
          <CheckRow
            key={option}
            checked={filter.labels.includes(option)}
            onChange={(checked) =>
              onChange((current) =>
                current.kind === 'select'
                  ? {
                      ...current,
                      labels: toggled(current.labels, option, checked),
                    }
                  : current,
              )
            }
          >
            {option}
          </CheckRow>
        ))}
      {filter.kind === 'number' && (
        <div className="flex items-center gap-2 py-1">
          <NumberInput
            label={`${label}: from`}
            placeholder="From"
            value={filter.from}
            onChange={(from) => onChange((current) => (current.kind === 'number' ? { ...current, from } : current))}
          />
          <span className="text-muted-foreground">to</span>
          <NumberInput
            label={`${label}: to`}
            placeholder="To"
            value={filter.to}
            onChange={(to) => onChange((current) => (current.kind === 'number' ? { ...current, to } : current))}
          />
        </div>
      )}
      {filter.kind === 'date' && (
        <div className="flex flex-col gap-2 py-1">
          <DatePicker
            label={`${label}: from`}
            placeholder="From"
            className="sm:w-full"
            value={filter.from ?? ''}
            max={filter.to ?? undefined}
            onChange={(from) =>
              onChange((current) => (current.kind === 'date' ? { ...current, from: from || null } : current))
            }
          />
          <DatePicker
            label={`${label}: to`}
            placeholder="To"
            className="sm:w-full"
            value={filter.to ?? ''}
            min={filter.from ?? undefined}
            onChange={(to) =>
              onChange((current) => (current.kind === 'date' ? { ...current, to: to || null } : current))
            }
          />
        </div>
      )}
      <CheckRow checked={filter.noAnswer} onChange={(noAnswer) => onChange((current) => ({ ...current, noAnswer }))}>
        No answer
      </CheckRow>
    </>
  );
}

function FilterGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <fieldset className="flex min-w-0 flex-col">
      <legend className="mb-1 font-medium wrap-anywhere">{label}</legend>
      {children}
    </fieldset>
  );
}

function CheckRow({
  checked,
  onChange,
  children,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  children: ReactNode;
}) {
  return (
    <Label className="min-h-11 py-1 leading-snug font-normal sm:min-h-8">
      <Checkbox checked={checked} onCheckedChange={onChange} />
      <span className="min-w-0 wrap-anywhere">{children}</span>
    </Label>
  );
}

/** Keeps the text while it is typed ("1.", "-"), and passes on a number, or null for an empty box. */
function NumberInput({
  label,
  placeholder,
  value,
  onChange,
}: {
  label: string;
  placeholder: string;
  value: number | null;
  onChange: (value: number | null) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <Input
      type="number"
      inputMode="decimal"
      step="any"
      aria-label={label}
      placeholder={placeholder}
      value={draft ?? (value === null ? '' : String(value))}
      onChange={(event) => {
        const text = event.target.value;
        setDraft(text);
        const number = text === '' ? null : Number(text);
        if (number === null || Number.isFinite(number)) onChange(number);
      }}
      onBlur={() => setDraft(null)}
    />
  );
}

function toggled<T>(chosen: T[], value: T, checked: boolean): T[] {
  const others = chosen.filter((other) => other !== value);
  return checked ? [...others, value] : others;
}

function labelsOf(filter: AnswerFilter | undefined): string[] {
  return filter?.kind === 'select' ? filter.labels : [];
}
