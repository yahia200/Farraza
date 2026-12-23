'use client';

import { useId, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ImageUpIcon, LinkIcon, Trash2Icon } from 'lucide-react';
import { Controller, type UseFormReturn } from 'react-hook-form';
import { LOGO_CONTENT_TYPES } from '@repo/shared';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldError, FieldTitle } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Spinner } from '@/components/ui/spinner';
import { prepareLogo } from '@/lib/prepare-logo';
import { initials } from './initials';
import { useLogoPreview, type CurrentLogo, type LogoFormValues } from './logo-form';

// Animate UI's panel motion (web.md): in 300 ms, out 150 ms, ease.out, a 5px blur.
const EASE_OUT = [0.23, 1, 0.32, 1] as const;

/**
 * The logo control of all three company forms: a preview, "Upload image", "Use a link" (the link
 * field, in a popover) and "Remove". Picking a file clears the link and typing a link drops the
 * file, so only one of them is waiting to be saved. Nothing changes on the server until Save.
 */
export function LogoField<T extends LogoFormValues>({
  form: parentForm,
  current,
  companyName,
  canEdit = true,
  onPreparingChange,
}: {
  form: UseFormReturn<T>;
  current: CurrentLogo;
  /** For the preview's initials. */
  companyName: string;
  canEdit?: boolean;
  /** True while a picked file is being shrunk, so the form can hold its Save button. */
  onPreparingChange: (preparing: boolean) => void;
}) {
  // RHF's types are invariant: a form with more fields than the logo's needs the cast.
  const form = parentForm as unknown as UseFormReturn<LogoFormValues>;
  const id = useId();
  const reduceMotion = useReducedMotion();
  const input = useRef<HTMLInputElement>(null);
  // Counts every choice, so a slow shrink can't overwrite what was chosen after it.
  const choice = useRef(0);
  const [preparing, setPreparing] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const preview = useLogoPreview(form.control, current);

  const enter = { duration: reduceMotion ? 0 : 0.3, ease: EASE_OUT };
  const hidden = { opacity: 0, filter: reduceMotion ? 'blur(0px)' : 'blur(5px)' };
  const shown = { opacity: 1, filter: 'blur(0px)', transition: enter };
  const gone = { ...hidden, transition: { duration: reduceMotion ? 0 : 0.15 } };

  function busy(value: boolean) {
    setPreparing(value);
    onPreparingChange(value);
  }

  function set<K extends 'logoUrl' | 'logoRemoved' | 'logoFile'>(name: K, value: LogoFormValues[K]) {
    form.setValue(name, value as never, { shouldDirty: true });
  }

  async function pick(picked: File) {
    const mine = ++choice.current;
    form.clearErrors(['logoFile', 'logoUrl']);
    busy(true);
    const prepared = await prepareLogo(picked);
    if (mine !== choice.current) return;
    busy(false);
    if ('error' in prepared) {
      // The earlier choice stays as it was.
      form.setError('logoFile', { message: prepared.error });
      return;
    }
    set('logoUrl', '');
    set('logoRemoved', false);
    set('logoFile', prepared.file);
  }

  /** Removing or typing a link: a file still being shrunk is dropped, and so is its error. */
  function abandonPick() {
    choice.current += 1;
    if (preparing) busy(false);
    form.clearErrors('logoFile');
  }

  /**
   * Over a live logo, a picked file (also one still being shrunk) is only dropped. Otherwise Save
   * clears the logo, also when this form doesn't know of one, such as after a save that uploaded
   * the file and then failed.
   */
  function remove() {
    const picked = preparing || form.getValues('logoFile') !== null;
    const dropsPick = picked && current.source !== null;
    abandonPick();
    set('logoFile', null);
    set('logoUrl', dropsPick ? (form.formState.defaultValues?.logoUrl ?? '') : '');
    set('logoRemoved', !dropsPick);
  }

  return (
    <Controller
      name="logoFile"
      control={form.control}
      render={({ fieldState: fileState }) => (
        <Controller
          name="logoUrl"
          control={form.control}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid || fileState.invalid} aria-labelledby={`${id}-title`}>
              <FieldTitle id={`${id}-title`}>Logo</FieldTitle>
              <FieldDescription id={`${id}-hint`}>PNG, JPEG or WebP, up to 2 MB.</FieldDescription>
              <div className="flex flex-wrap items-center gap-3">
                <AnimatePresence initial={false} mode="popLayout">
                  <motion.span
                    key={preview.kind === 'file' ? preview.src : preview.kind}
                    initial={hidden}
                    animate={shown}
                    exit={gone}
                    className="flex shrink-0"
                  >
                    {/* The Avatar falls back to initials until the image loads, or if it can't. */}
                    <Avatar className="size-10">
                      {preview.src && !fieldState.invalid && <AvatarImage src={preview.src} alt="" />}
                      <AvatarFallback className="text-xs">{initials(companyName)}</AvatarFallback>
                    </Avatar>
                  </motion.span>
                </AnimatePresence>
                {canEdit && (
                  <>
                    <input
                      ref={input}
                      type="file"
                      accept={LOGO_CONTENT_TYPES.join(',')}
                      className="hidden"
                      onChange={(event) => {
                        const [picked] = event.target.files ?? [];
                        // Cleared, so picking the same file again still fires.
                        event.target.value = '';
                        if (picked) void pick(picked);
                      }}
                    />
                    <Button type="button" variant="outline" disabled={preparing} onClick={() => input.current?.click()}>
                      {preparing ? <Spinner data-icon="inline-start" /> : <ImageUpIcon data-icon="inline-start" />}
                      Upload image
                    </Button>
                    <Popover open={linkOpen} onOpenChange={setLinkOpen}>
                      <PopoverTrigger
                        render={<Button type="button" variant="outline" />}
                        aria-invalid={fieldState.invalid}
                        aria-describedby={`${id}-hint`}
                      >
                        <LinkIcon data-icon="inline-start" />
                        Use a link
                      </PopoverTrigger>
                      <PopoverContent align="start" collisionPadding={16} className="w-80 max-w-[calc(100vw-2rem)] gap-2">
                        <Input
                          {...field}
                          type="url"
                          aria-label="Logo link"
                          placeholder="https://example.com/logo.png"
                          aria-invalid={fieldState.invalid}
                          onChange={(event) => {
                            field.onChange(event);
                            if (!event.target.value) return;
                            abandonPick();
                            set('logoFile', null);
                            set('logoRemoved', false);
                          }}
                          // The popover is portalled out of the <form>, so Enter wouldn't do anything on its own.
                          onKeyDown={(event) => {
                            if (event.key !== 'Enter') return;
                            event.preventDefault();
                            setLinkOpen(false);
                          }}
                        />
                        {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                      </PopoverContent>
                    </Popover>
                    <AnimatePresence initial={false}>
                      {preview.kind !== 'none' && (
                        <motion.span key="remove" initial={hidden} animate={shown} exit={gone} className="flex">
                          <Button type="button" variant="ghost" onClick={remove}>
                            <Trash2Icon data-icon="inline-start" />
                            Remove
                          </Button>
                        </motion.span>
                      )}
                    </AnimatePresence>
                  </>
                )}
              </div>
              {/* The link's error shows in the popover while it is open, and here once it is closed. */}
              {(fileState.invalid || (fieldState.invalid && !linkOpen)) && (
                <FieldError errors={[fileState.error, linkOpen ? undefined : fieldState.error].filter(Boolean)} />
              )}
            </Field>
          )}
        />
      )}
    />
  );
}
