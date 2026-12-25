'use client';

import { useState } from 'react';
import { unstable_rethrow } from 'next/navigation';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { applyActionFailure } from '@/components/forms/apply-action-failure';
import type { MyCompany } from '@/lib/dal';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, FieldError, FieldGroup, FieldLabel, FieldSet } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { toast } from '@/components/ui/toast';
import { BrandingFields } from './branding-fields';
import { logoDefaults, saveCompanyBranding, settingsValuesSchema, type SettingsValues } from './logo-form';

/**
 * Company settings, saved through PATCH /api/companies/:slug.
 * Same form pattern as the auth forms: https://ui.shadcn.com/docs/forms/react-hook-form
 */
export function CompanySettingsForm({ company }: { company: MyCompany }) {
  // Mirrors CompanyPolicy.update in the API, which enforces it anyway (403).
  const canEdit = company.role === 'owner' || company.role === 'admin';
  const [formError, setFormError] = useState<string>();
  const [preparingLogo, setPreparingLogo] = useState(false);
  const currentLogo = { source: company.logoSource, url: company.logoUrl };

  const form = useForm<SettingsValues>({
    resolver: zodResolver(settingsValuesSchema),
    defaultValues: {
      name: company.name,
      brandColor: company.brandColor ?? '',
      ...logoDefaults(currentLogo),
    },
  });
  // For the logo preview's initials. useWatch, not form.watch(): https://react-hook-form.com/docs/usewatch
  const name = useWatch({ control: form.control, name: 'name' });

  async function onSubmit(values: SettingsValues) {
    setFormError(undefined);
    try {
      const result = await saveCompanyBranding(company.slug, form.formState.defaultValues ?? {}, values);
      if (result.saved) {
        toast.add({ type: 'success', title: 'Settings saved' });
        // The saved values become the new baseline, so the form is no longer "dirty". The file is
        // now the live logo, which the refreshed `company` shows.
        form.reset({ ...values, logoFile: null, logoRemoved: false });
        return;
      }
      setFormError(applyActionFailure(form, result));
    } catch (error) {
      unstable_rethrow(error); // a redirect to sign-in must not be swallowed
      // The action returns API failures, but a dropped connection or a server error still throws.
      setFormError("We couldn't save your settings. Check your connection and try again.");
    }
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} noValidate className="max-w-xl">
      <FieldSet disabled={!canEdit}>
        <FieldGroup>
          {!canEdit && (
            <Alert>
              <AlertDescription>Only owners and admins can change these settings.</AlertDescription>
            </Alert>
          )}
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
                <FieldLabel htmlFor="company-name">Company name</FieldLabel>
                <Input {...field} id="company-name" autoComplete="organization" aria-invalid={fieldState.invalid} />
                {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
              </Field>
            )}
          />

          <BrandingFields
            form={form}
            currentLogo={currentLogo}
            companyName={name || company.name}
            canEdit={canEdit}
            onPreparingChange={setPreparingLogo}
          />

          {canEdit && (
            <Button type="submit" className="self-start" disabled={form.formState.isSubmitting || preparingLogo || !form.formState.isDirty}>
              {form.formState.isSubmitting && <Spinner data-icon="inline-start" />}
              Save changes
            </Button>
          )}
        </FieldGroup>
      </FieldSet>
    </form>
  );
}
