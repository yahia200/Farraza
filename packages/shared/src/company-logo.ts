/**
 * The company logo's rules, shared by the API and the web app
 * (`.scratch/company-logo-upload/spec.md`, `docs/adr/0009-*.md`).
 *
 * A company has at most one logo: an image it uploaded, kept in the public bucket at one fixed
 * key, or a link it pasted, kept in `companies.logo_url`. Whichever was saved last wins.
 */

/** The types a logo may be. Never SVG, which can carry script. */
export const LOGO_CONTENT_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;
/** The largest file the control takes; anything over is refused when picked. */
export const LOGO_MAX_PICK_BYTES = 2 * 1024 * 1024;
/**
 * The largest file that is sent and stored, after the browser has shrunk it. Under the 1 MB
 * default body limit of a Next.js Server Action, with room for the multipart envelope.
 */
export const LOGO_MAX_UPLOAD_BYTES = 900 * 1024;
/** The longest side the browser shrinks a logo to, in pixels. */
export const LOGO_MAX_DIMENSION = 512;

/** What the API, and the web app for a 413, say about a file it won't take. */
export const LOGO_REFUSED_MESSAGE = 'Pick a PNG, JPEG or WebP image of 900 KB or less.';

export function isLogoContentType(contentType: string): boolean {
  return (LOGO_CONTENT_TYPES as readonly string[]).includes(contentType);
}

/** Why a picked file is refused, or `null` when it can be shrunk and uploaded. */
export function checkLogoPick({ contentType, sizeBytes }: { contentType: string; sizeBytes: number }): string | null {
  if (!isLogoContentType(contentType)) return 'Pick a PNG, JPEG or WebP image.';
  if (sizeBytes > LOGO_MAX_PICK_BYTES) return 'Pick an image of 2 MB or less.';
  return null;
}

/** Where the live logo comes from; `null` next to it means there is none. */
export type LogoSource = 'upload' | 'link';

/** The one object a company's uploads are written to, over the previous one. */
export function companyLogoKey(companyId: string): string {
  return `${companyId}/logo`;
}

/**
 * What every response calls `logoUrl`, and where it came from. The bucket's address is a setting
 * (`S3_PUBLIC_URL`), never stored, and `?v=` is the upload time, so a new upload is a new URL and
 * the object can be cached forever.
 */
export function companyLogo({
  publicUrl,
  companyId,
  logoUrl,
  logoUploadedAt,
}: {
  publicUrl: string;
  companyId: string;
  logoUrl: string | null;
  logoUploadedAt: Date | null;
}): { logoUrl: string | null; logoSource: LogoSource | null } {
  if (logoUploadedAt) {
    const base = publicUrl.replace(/\/+$/, '');
    return {
      logoUrl: `${base}/${companyLogoKey(companyId)}?v=${logoUploadedAt.getTime()}`,
      logoSource: 'upload',
    };
  }
  return { logoUrl, logoSource: logoUrl ? 'link' : null };
}

/**
 * What a company form's Save does with the logo. It goes by what was changed in the form, not by
 * the live logo: a form loaded before someone else changed the logo must not undo that change when
 * its own user only renames the company.
 *
 * `logoUrl` left out keeps the logo, a string sets a link, `null` removes link and upload alike.
 */
export function planLogoSave({
  link,
  loadedLink,
  hasFile,
  removed,
}: {
  /** The link field now. */
  link: string;
  /** The link field as the form loaded or last saved: empty unless a linked logo was live. */
  loadedLink: string;
  /** A file is picked and waiting to be saved. */
  hasFile: boolean;
  /** Remove was pressed. */
  removed: boolean;
}): { upload: boolean; logoUrl?: string | null } {
  if (hasFile) return { upload: true };
  if (removed) return { upload: false, logoUrl: null };
  if (link === loadedLink) return { upload: false };
  return { upload: false, logoUrl: link || null };
}
