'use client';

import { useEffect, useState } from 'react';
import { useWatch, type Control } from 'react-hook-form';
import { z } from 'zod';
import {
  companyBrandingFormSchema,
  companySettingsFormSchema,
  planLogoSave,
  type LogoSource,
} from '@repo/shared';
import { updateCompanySettings, uploadCompanyLogo } from '@/app/actions/companies';
import type { ActionFailure } from '@/lib/action-failure';

/**
 * The logo's part of the three company forms: its values, what the preview shows, and what Save
 * sends. The picked file is a form value, so it makes the form dirty and Cancel drops it.
 */
const logoShape = { logoFile: z.instanceof(File).nullable(), logoRemoved: z.boolean() };

export const brandingValuesSchema = companyBrandingFormSchema.extend(logoShape);
export type BrandingValues = z.infer<typeof brandingValuesSchema>;
export const settingsValuesSchema = companySettingsFormSchema.extend(logoShape);
export type SettingsValues = z.infer<typeof settingsValuesSchema>;
export type LogoFormValues = Pick<BrandingValues, 'logoUrl' | 'logoFile' | 'logoRemoved'>;

/** The live logo, as the API last answered it. */
export interface CurrentLogo {
  source: LogoSource | null;
  url: string | null;
}

/** The link field stays empty while an uploaded logo is live: its address is not a pasted link. */
export function logoDefaults({ source, url }: CurrentLogo): LogoFormValues {
  return { logoUrl: source === 'link' ? (url ?? '') : '', logoFile: null, logoRemoved: false };
}

/** What Save would show: the picked file, else the typed link, else the live upload. */
export function useLogoPreview<T extends LogoFormValues>(control: Control<T>, current: CurrentLogo) {
  const [logoUrl, logoFile, logoRemoved] = useWatch({
    // RHF's types are invariant: a form with more fields than the logo's needs the cast.
    control: control as unknown as Control<LogoFormValues>,
    name: ['logoUrl', 'logoFile', 'logoRemoved'],
  });
  const fileUrl = useObjectUrl(logoFile);

  if (logoFile) return { src: fileUrl, kind: 'file' as const };
  if (logoUrl) return { src: logoUrl, kind: 'link' as const };
  if (current.source === 'upload' && !logoRemoved) return { src: current.url ?? undefined, kind: 'live' as const };
  return { src: undefined, kind: 'none' as const };
}

/**
 * A local address for showing a picked file, revoked when the file is replaced or the form goes.
 * https://developer.mozilla.org/docs/Web/API/URL/createObjectURL_static
 */
function useObjectUrl(file: File | null): string | undefined {
  const [made, setMade] = useState<{ file: File; url: string }>();

  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    // Only an effect can pair creating the address with revoking it.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMade({ file, url });
    return () => URL.revokeObjectURL(url);
  }, [file]);

  return made && made.file === file ? made.url : undefined;
}

type SaveResult = ActionFailure<'name' | 'logoUrl' | 'brandColor' | 'logoFile'> & { saved?: boolean };

/**
 * Save: the picked file first, then the rest. A refused file stops there, so nothing else changes.
 * The caller's resolver has already checked the name and color. `loadedLink` is the form's default
 * for the link field (`formState.defaultValues`), which `planLogoSave` compares against.
 */
export async function saveCompanyBranding(
  slug: string,
  loadedLink: string,
  values: BrandingValues & { name: string },
): Promise<SaveResult> {
  const plan = planLogoSave({
    loadedLink,
    link: values.logoUrl,
    hasFile: values.logoFile !== null,
    removed: values.logoRemoved,
  });

  if (plan.upload && values.logoFile) {
    const body = new FormData();
    body.set('file', values.logoFile);
    const uploaded = await uploadCompanyLogo(slug, body);
    if (!uploaded.saved) return uploaded;
  }

  return updateCompanySettings(slug, {
    name: values.name,
    brandColor: values.brandColor || null,
    ...(plan.logoUrl !== undefined && { logoUrl: plan.logoUrl }),
  });
}
