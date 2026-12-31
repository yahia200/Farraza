'use client';

import { useEffect, useId, useLayoutEffect, useRef, useState, type SubmitEvent } from 'react';
import { unstable_rethrow } from 'next/navigation';
import { Controller, useForm, type UseFormReturn } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Fade } from '@animate-ui/react/primitives/effects/fade';
import { createCompanySchema, type CreateCompanyInput } from '@repo/shared';
import { findCompanyAddress, type AddCompanyResult, type CompanyAddressResult } from '@/app/actions/companies';
import { applyActionFailure } from '@/components/forms/apply-action-failure';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel, FieldTitle } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { callFailedMessage, MAY_HAVE_WORKED_MESSAGE } from '@/lib/action-failure';

interface Notice {
  text: string;
  variant: 'destructive' | 'warning';
}

/**
 * Creates a company, on onboarding and "Add company": the name, then the web address it will get,
 * which can't be changed later, with "Create company" and a way back. The address is asked for once,
 * when the name is confirmed. Nothing holds it meanwhile, so if someone else takes it, a new one is
 * shown to confirm: the company never gets an address that was not on screen.
 *
 * `create` either leaves the page or returns, with the `slug` when the company exists.
 * Form pattern: https://ui.shadcn.com/docs/forms/react-hook-form
 */
export function CreateCompanyForm({
  create,
  onCreated,
  onCreatingChange,
}: {
  create: (input: CreateCompanyInput) => Promise<AddCompanyResult>;
  onCreated?: (company: { slug: string; name: string }) => void;
  onCreatingChange?: (creating: boolean) => void;
}) {
  const [slug, setSlug] = useState<string>();
  const [notice, setNotice] = useState<Notice>();
  const [cameBack, setCameBack] = useState(false);
  const form = useForm<CreateCompanyInput>({
    resolver: zodResolver(createCompanySchema),
    defaultValues: { name: '' },
  });

  // Next.js keeps this page mounted but hidden (Activity) after you leave it. Ask for the address
  // again when they come back: this one may be long gone (02-guides/preserving-ui-state.md).
  useLayoutEffect(() => {
    return () => {
      setSlug(undefined);
      setNotice(undefined);
    };
  }, []);

  function backToName(problem?: string) {
    setSlug(undefined);
    setCameBack(true);
    setNotice(problem ? { text: problem, variant: 'destructive' } : undefined);
  }

  async function showAddress({ name }: CreateCompanyInput, reason?: Notice) {
    setNotice(undefined);
    let result: CompanyAddressResult;
    try {
      result = await findCompanyAddress({ name });
    } catch (error) {
      result = { formError: callFailedMessage(error) };
    }
    if (result.slug) {
      setSlug(result.slug);
      setNotice(reason);
      return;
    }
    backToName(applyActionFailure(form, result));
  }

  async function createCompany({ name }: CreateCompanyInput) {
    setNotice(undefined);
    let result: AddCompanyResult;
    onCreatingChange?.(true);
    try {
      result = await create({ name, slug });
    } catch (error) {
      unstable_rethrow(error); // a redirect, to the new company or to sign-in, arrives as a thrown error
      // The reply was lost, so the company may exist: trying again would then be refused.
      result = { formError: MAY_HAVE_WORKED_MESSAGE };
    }
    onCreatingChange?.(false); // in one update with what follows
    if (result.slug) {
      onCreated?.({ slug: result.slug, name });
      return;
    }
    if (result.addressTaken) {
      await showAddress({ name }, { text: 'Someone just took that web address. Here is a new one.', variant: 'warning' });
      return;
    }
    const problem = applyActionFailure(form, result);
    if (result.fieldErrors) {
      backToName(problem);
    } else if (problem) {
      setNotice({ text: problem, variant: 'destructive' });
    }
  }

  const alert = notice && (
    <Alert variant={notice.variant}>
      <AlertDescription>{notice.text}</AlertDescription>
    </Alert>
  );

  if (slug === undefined) {
    return (
      // It fades in like the address does, but not when the page itself has just opened.
      <Fade key="name" initial={cameBack ? 'hidden' : false}>
        <NameStep form={form} alert={alert} onSubmit={form.handleSubmit((values) => showAddress(values))} />
      </Fade>
    );
  }
  return (
    <Fade key="address">
      <AddressStep
        name={form.getValues('name')}
        slug={slug}
        alert={alert}
        pending={form.formState.isSubmitting}
        onBack={() => backToName()}
        onSubmit={form.handleSubmit(createCompany)}
      />
    </Fade>
  );
}

function NameStep({
  form,
  alert,
  onSubmit,
}: {
  form: UseFormReturn<CreateCompanyInput>;
  alert: React.ReactNode;
  onSubmit: (event: SubmitEvent<HTMLFormElement>) => void;
}) {
  const inputId = useId();
  const { isSubmitting } = form.formState;
  return (
    <form onSubmit={onSubmit} noValidate>
      <FieldGroup>
        {alert}
        <Controller
          name="name"
          control={form.control}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel htmlFor={inputId}>Company name</FieldLabel>
              <Input
                {...field}
                id={inputId}
                autoComplete="organization"
                autoFocus
                aria-invalid={fieldState.invalid}
              />
              {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
            </Field>
          )}
        />
        <Button type="submit" className="self-end" disabled={isSubmitting}>
          {isSubmitting && <Spinner data-icon="inline-start" />}
          Continue
        </Button>
      </FieldGroup>
    </form>
  );
}

function AddressStep({
  name,
  slug,
  alert,
  pending,
  onBack,
  onSubmit,
}: {
  name: string;
  slug: string;
  alert: React.ReactNode;
  pending: boolean;
  onBack: () => void;
  onSubmit: (event: SubmitEvent<HTMLFormElement>) => void;
}) {
  const id = useId();
  const address = useRef<HTMLDivElement>(null);

  // The address, not "Create company": it is read out, also when a new one takes its place, and a
  // second press of Enter can't create a company whose address nobody has read.
  useEffect(() => address.current?.focus(), [slug]);

  return (
    <form onSubmit={onSubmit} noValidate>
      <FieldGroup>
        {alert}
        <Field
          ref={address}
          tabIndex={-1}
          aria-labelledby={`${id}-label ${id}-address`}
          aria-describedby={`${id}-note`}
          className="outline-none"
        >
          <FieldTitle id={`${id}-label`} className="wrap-anywhere">
            Web address for {name}
          </FieldTitle>
          {/* Only drawn after a click, so `window` is there. The public pages are served by this same app. */}
          <p id={`${id}-address`} className="rounded-2xl border bg-muted/50 px-4 py-3 font-medium wrap-anywhere">
            {window.location.host}/{slug}
          </p>
          <FieldDescription id={`${id}-note`}>
            Candidates find your jobs here. You can&apos;t change it later.
          </FieldDescription>
        </Field>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" disabled={pending} onClick={onBack}>
            Back
          </Button>
          <Button type="submit" disabled={pending}>
            {pending && <Spinner data-icon="inline-start" />}
            Create company
          </Button>
        </div>
      </FieldGroup>
    </form>
  );
}
