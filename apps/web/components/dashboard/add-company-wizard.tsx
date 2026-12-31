'use client';

import { useLayoutEffect, useState } from 'react';
import { unstable_rethrow, useRouter } from 'next/navigation';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { createCompanySchema, type CompanyCreationRefusal, type CreateCompanyInput } from '@repo/shared';
import { addCompany, type AddCompanyResult } from '@/app/actions/companies';
import { CompanyCreationRefused } from '@/components/company-creation-refused';
import { applyActionFailure } from '@/components/forms/apply-action-failure';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { MAY_HAVE_WORKED_MESSAGE } from '@/lib/action-failure';
import { BrandingFields } from './branding-fields';
import {
  brandingValuesSchema,
  logoDefaults,
  saveCompanyBranding,
  type BrandingValues,
  type CurrentLogo,
} from './logo-form';

interface CreatedCompany {
  slug: string;
  name: string;
}

/**
 * "Add company" in two steps. Step 1 creates the company; step 2 sets its
 * logo and color, or is skipped (they can be set later in Settings).
 * Each step follows the form pattern in https://ui.shadcn.com/docs/forms/react-hook-form
 *
 * `refusal` is why the user may not create one. Step 1 itself makes them an Owner, and its action
 * draws the page again with that refusal, possibly before the new company is known here. So it only
 * counts while nothing is being created, or it would take the place of step 2.
 */
export function AddCompanyWizard({ refusal, email }: { refusal: CompanyCreationRefusal | null; email: string }) {
  const [company, setCompany] = useState<CreatedCompany>();
  const [creating, setCreating] = useState(false);

  // Next.js keeps this page mounted but hidden (Activity) after you leave it,
  // state included. Start over at step 1 whenever it's hidden, so coming back
  // never shows step 2 for a company you already finished. The cleanup runs
  // as the page is hidden, so there's no flash of step 1 before navigating
  // (02-guides/preserving-ui-state.md, "Expandable UI").
  useLayoutEffect(() => {
    return () => {
      setCompany(undefined);
      setCreating(false); // still set when the action led to sign-in
    };
  }, []);

  if (refusal && !company && !creating) {
    return (
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>Add a company</CardTitle>
        </CardHeader>
        <CardContent>
          <CompanyCreationRefused refusal={refusal} email={email} />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="w-full max-w-md">
      <CardHeader>
        <CardDescription>Step {company ? 2 : 1} of 2</CardDescription>
        <CardTitle>{company ? `Brand ${company.name}` : 'Add a company'}</CardTitle>
        <CardDescription>
          {company
            ? 'Shown to candidates on your job pages. You can change these later in Settings.'
            : 'You will be its owner.'}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {company ? <BrandingStep company={company} /> : <NameStep onCreated={setCompany} onCreatingChange={setCreating} />}
      </CardContent>
    </Card>
  );
}

function NameStep({
  onCreated,
  onCreatingChange,
}: {
  onCreated: (company: CreatedCompany) => void;
  onCreatingChange: (creating: boolean) => void;
}) {
  const [formError, setFormError] = useState<string>();
  const form = useForm<CreateCompanyInput>({
    resolver: zodResolver(createCompanySchema),
    defaultValues: { name: '' },
  });

  async function onSubmit(values: CreateCompanyInput) {
    setFormError(undefined);
    let result: AddCompanyResult;
    onCreatingChange(true);
    try {
      result = await addCompany(values);
    } catch (error) {
      unstable_rethrow(error); // a redirect to sign-in must not be swallowed
      // The reply was lost, so the company may exist: trying again would then be refused.
      result = { formError: MAY_HAVE_WORKED_MESSAGE };
    }
    onCreatingChange(false); // in one update with what follows
    if (result.slug) {
      onCreated({ slug: result.slug, name: values.name });
      return;
    }
    setFormError(applyActionFailure(form, result));
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} noValidate>
      <FieldGroup>
        {formError && (
          <Alert variant="destructive">
            <AlertDescription>{formError}</AlertDescription>
          </Alert>
        )}
        <Controller
          name="name"
          control={form.control}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel htmlFor="new-company-name">Company name</FieldLabel>
              <Input
                {...field}
                id="new-company-name"
                autoComplete="organization"
                autoFocus
                aria-invalid={fieldState.invalid}
              />
              {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
            </Field>
          )}
        />
        <Button type="submit" className="self-end" disabled={form.formState.isSubmitting}>
          {form.formState.isSubmitting && <Spinner data-icon="inline-start" />}
          Continue
        </Button>
      </FieldGroup>
    </form>
  );
}

/** A company just created has no logo yet. */
const NO_LOGO: CurrentLogo = { source: null, url: null };

function BrandingStep({ company }: { company: CreatedCompany }) {
  const router = useRouter();
  const [formError, setFormError] = useState<string>();
  const [preparingLogo, setPreparingLogo] = useState(false);
  const form = useForm<BrandingValues>({
    resolver: zodResolver(brandingValuesSchema),
    defaultValues: { brandColor: '', ...logoDefaults(NO_LOGO) },
  });
  const dashboard = `/dashboard/${company.slug}`;

  async function onSubmit(values: BrandingValues) {
    setFormError(undefined);
    try {
      const result = await saveCompanyBranding(company.slug, form.formState.defaultValues ?? {}, values);
      if (result.saved) {
        router.push(dashboard);
        return;
      }
      setFormError(applyActionFailure(form, result));
    } catch (error) {
      unstable_rethrow(error); // a redirect to sign-in must not be swallowed
      // The action returns API failures, but a dropped connection or a server error still throws.
      setFormError("We couldn't save your branding. Check your connection and try again.");
    }
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} noValidate>
      <FieldGroup>
        {formError && (
          <Alert variant="destructive">
            <AlertDescription>{formError}</AlertDescription>
          </Alert>
        )}
        <BrandingFields
          form={form}
          currentLogo={NO_LOGO}
          companyName={company.name}
          onPreparingChange={setPreparingLogo}
        />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={() => router.push(dashboard)}>
            Skip for now
          </Button>
          <Button type="submit" disabled={form.formState.isSubmitting || preparingLogo || !form.formState.isDirty}>
            {form.formState.isSubmitting && <Spinner data-icon="inline-start" />}
            Finish
          </Button>
        </div>
      </FieldGroup>
    </form>
  );
}
