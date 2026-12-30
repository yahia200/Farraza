/**
 * Turns a seeded CV into the two things a real submit leaves behind: a one-page PDF, and the text the
 * applicant's browser would have read from it (ADR-0006).
 *
 * The PDF is the smallest that opens: two built-in fonts, one page, no compression. The same approach
 * as apps/e2e/support/cvs/make-cvs.ts. Format: https://opensource.adobe.com/dc-acrobat-sdk-docs/pdfstandards/PDF32000_2008.pdf
 * (7.5 "File Structure", 9.4 "Text Objects").
 */

export interface Cv {
  headline: string;
  profile: string[];
  experience: { role: string; place: string; years: string; did: string[] }[];
  education: string;
  skills: string;
}

export interface Contact {
  name: string;
  email: string;
  phone: string;
}

type Style = 'name' | 'heading' | 'strong' | 'plain';
type Line = { text: string; style: Style };

/** Font, size, and how far below the line before it. */
const STYLES: Record<Style, { font: 'Bold' | 'Plain'; size: number; drop: number }> = {
  name: { font: 'Bold', size: 20, drop: 0 },
  heading: { font: 'Bold', size: 13, drop: 30 },
  strong: { font: 'Bold', size: 10.5, drop: 18 },
  plain: { font: 'Plain', size: 10.5, drop: 15 },
};

/** Nothing wraps, so a longer line would run off the page. */
const MAX_LINE_LENGTH = 95;

function linesOf(cv: Cv, { name, email, phone }: Contact): Line[] {
  const plain = (text: string): Line => ({ text, style: 'plain' });
  const heading = (text: string): Line => ({ text, style: 'heading' });
  return [
    { text: name, style: 'name' },
    plain(cv.headline),
    plain(`Email: ${email}`),
    plain(`Phone: ${phone}`),
    heading('Profile'),
    ...cv.profile.map(plain),
    heading('Experience'),
    ...cv.experience.flatMap(({ role, place, years, did }): Line[] => [
      { text: `${role}, ${place}, ${years}`, style: 'strong' },
      ...did.map(plain),
    ]),
    heading('Education'),
    plain(cv.education),
    heading('Skills'),
    plain(cv.skills),
  ];
}

/** The PDF's bytes and its text, one line of text per printed line. */
export function makeCv(cv: Cv, contact: Contact): { pdf: Buffer; text: string } {
  const lines = linesOf(cv, contact);
  for (const { text } of lines) {
    if (text.length > MAX_LINE_LENGTH) throw new Error(`${contact.name}'s CV: this line is too long: "${text}"`);
    if (/[^\x20-\x7e]/.test(text)) throw new Error(`${contact.name}'s CV: use plain ASCII: "${text}"`);
  }
  return { pdf: toPdf(lines), text: lines.map((line) => line.text).join('\n') };
}

function toPdf(lines: Line[]): Buffer {
  const content = [
    'BT 60 780 Td',
    ...lines.map(({ text, style }) => {
      const { font, size, drop } = STYLES[style];
      return `/${font} ${size} Tf 0 -${drop} Td (${text.replace(/[\\()]/g, '\\$&')}) Tj`;
    }),
    'ET',
  ].join('\n');
  const font = (base: string) => `<< /Type /Font /Subtype /Type1 /BaseFont /${base} /Encoding /WinAnsiEncoding >>`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /Bold 5 0 R /Plain 6 0 R >> >> >>',
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    font('Helvetica-Bold'),
    font('Helvetica'),
  ];
  let file = '%PDF-1.4\n';
  const offsets = objects.map((object, index) => {
    const offset = file.length;
    file += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return `${String(offset).padStart(10, '0')} 00000 n \n`;
  });
  const size = objects.length + 1;
  file +=
    `xref\n0 ${size}\n0000000000 65535 f \n${offsets.join('')}` +
    `trailer\n<< /Size ${size} /Root 1 0 R >>\nstartxref\n${file.length}\n%%EOF\n`;
  return Buffer.from(file, 'latin1');
}
