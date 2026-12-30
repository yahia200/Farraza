'use client';

import { Controller, type Path, type UseFormReturn } from 'react-hook-form';
import {
  FILE_KINDS,
  MIN_FILE_SIZE_MB,
  formatDurationInWords,
  kindsNeedDuration,
  maxFileSizeMb,
  suggestedMaxSizeMb,
  type FileKind,
} from '@repo/shared';
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { FILE_KIND_OPTIONS } from './field-types';
import type { BuilderValues } from './question-card';

/**
 * The settings of a file question (an Attachment): the one kind of file it accepts and the largest
 * size, with the size following the builder's suggestion for that kind until it is edited.
 *
 * The length limit is shown only for video and audio (`kindsNeedDuration`): it is required then, and
 * is cleared to null on switching to another kind, which is what the shared schema expects. A draft
 * saved with several kinds has none selected, and no size range, until one is chosen.
 * `readOnly` / `disabled` are set on each control, as in the other editors (see QuestionCard).
 */
export function FileConfigEditor({
  form,
  index,
  idPrefix,
  kinds,
  maxSizeMb,
  maxDurationSeconds,
  kindsError,
  readOnly,
  disabled,
}: {
  form: UseFormReturn<BuilderValues>;
  index: number;
  idPrefix: string;
  /** The question's live settings, so switching kind can compare the size with its suggestion. */
  kinds: readonly FileKind[];
  maxSizeMb: number;
  maxDurationSeconds: number | null;
  kindsError?: string;
  readOnly: boolean;
  disabled: boolean;
}) {
  const kindsPath = `fields.${index}.config.kinds` as Path<BuilderValues>;
  const sizePath = `fields.${index}.config.maxSizeMb` as Path<BuilderValues>;
  const durationPath = `fields.${index}.config.maxDurationSeconds` as Path<BuilderValues>;
  const kind = kinds.length === 1 ? kinds[0] : undefined;
  const max = kind && maxFileSizeMb(kind);
  const suggested = kind && suggestedMaxSizeMb(kind);

  function choose(next: FileKind, onChange: (next: FileKind[]) => void) {
    onChange([next]);
    // Keep the size at the suggestion while the recruiter hasn't chosen a size of their own.
    if (maxSizeMb === suggested) {
      form.setValue(sizePath, suggestedMaxSizeMb(next), {
        shouldDirty: true,
        shouldValidate: form.formState.isSubmitted,
      });
    } else if (form.formState.isSubmitted) {
      // A size they chose stays, but its allowed range is the new kind's.
      void form.trigger(sizePath);
    }
    // The length limit belongs to video and audio only.
    if (!kindsNeedDuration([next]) && maxDurationSeconds !== null) {
      form.setValue(durationPath, null, { shouldDirty: true, shouldValidate: form.formState.isSubmitted });
    } else if (form.formState.isSubmitted) {
      void form.trigger(durationPath);
    }
  }

  return (
    <>
      <Controller
        name={kindsPath}
        control={form.control}
        render={({ field: input }) => (
          <fieldset className="grid gap-2" aria-describedby={kindsError ? `${idPrefix}-kinds-error` : undefined}>
            <legend className="mb-1 text-sm font-medium">Accepted file</legend>
            <RadioGroup
              value={kind ?? ''}
              onValueChange={(next) => choose(next as FileKind, input.onChange)}
              readOnly={readOnly}
              disabled={disabled}
              className="gap-2"
            >
              {FILE_KINDS.map((option) => (
                <Label key={option} className="font-normal">
                  <RadioGroupItem value={option} aria-invalid={Boolean(kindsError)} />
                  {FILE_KIND_OPTIONS[option].label}
                  <span className="text-muted-foreground">({FILE_KIND_OPTIONS[option].formats})</span>
                </Label>
              ))}
            </RadioGroup>
            {kindsError && <FieldError id={`${idPrefix}-kinds-error`}>{kindsError}</FieldError>}
          </fieldset>
        )}
      />

      <Controller
        name={sizePath}
        control={form.control}
        render={({ field: input, fieldState }) => (
          <Field data-invalid={fieldState.invalid}>
            <FieldLabel htmlFor={`${idPrefix}-size`}>Maximum file size (MB)</FieldLabel>
            <Input
              id={`${idPrefix}-size`}
              readOnly={readOnly}
              disabled={disabled}
              type="number"
              inputMode="numeric"
              min={MIN_FILE_SIZE_MB}
              max={max}
              className="w-32"
              value={String(input.value ?? '')}
              // A number in the schema, so convert; an empty box stays NaN and fails validation.
              onChange={(event) => input.onChange(event.target.valueAsNumber)}
              onBlur={input.onBlur}
              aria-describedby={`${idPrefix}-size-help`}
              aria-invalid={fieldState.invalid}
            />
            <FieldDescription id={`${idPrefix}-size-help`}>
              {kind ? `From ${MIN_FILE_SIZE_MB} to ${max} MB. Suggested: ${suggested} MB.` : 'Choose a kind of file first.'}
            </FieldDescription>
            {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
          </Field>
        )}
      />

      {kindsNeedDuration(kinds) && (
        <Controller
          name={durationPath}
          control={form.control}
          render={({ field: input, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel htmlFor={`${idPrefix}-duration`}>Maximum length (seconds)</FieldLabel>
              <Input
                id={`${idPrefix}-duration`}
                readOnly={readOnly}
                disabled={disabled}
                type="number"
                inputMode="numeric"
                min={1}
                className="w-32"
                value={input.value === null || input.value === undefined ? '' : String(input.value)}
                // Empty is null, which the schema refuses while video or audio is allowed.
                onChange={(event) => input.onChange(event.target.value === '' ? null : event.target.valueAsNumber)}
                onBlur={input.onBlur}
                aria-describedby={`${idPrefix}-duration-help`}
                aria-invalid={fieldState.invalid}
              />
              <FieldDescription id={`${idPrefix}-duration-help`}>
                Required. Longer files are turned away before they upload.
                {Number.isInteger(maxDurationSeconds) && (maxDurationSeconds ?? 0) >= 1 && (
                  <> That is {formatDurationInWords(maxDurationSeconds as number)}.</>
                )}
              </FieldDescription>
              {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
            </Field>
          )}
        />
      )}
    </>
  );
}
