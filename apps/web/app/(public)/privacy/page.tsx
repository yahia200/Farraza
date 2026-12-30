import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import Link from 'next/link';
import LogoName from '@/components/logo-name';

export const metadata: Metadata = {
  title: 'Privacy · Farraza',
  description: 'What happens to your data when you apply for a job through Farraza.',
};

/**
 * The privacy page, linked from the apply form and the site footer. It is for
 * applicants, and describes what the code does: a change to what is collected,
 * to who can see it, to the CV comparison (ADR-0010) or to a host changes this
 * text too. `privacy` is a reserved company slug (RESERVED_COMPANY_SLUGS in
 * @repo/shared), or this page would hide that company's own.
 */
export default function PrivacyPage() {
  return (
    // Same frame as the company and apply pages.
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-10 px-4 py-10 leading-relaxed sm:py-14">
      <header className="flex flex-col gap-4">
        <Link href="/" className="w-fit">
          <LogoName className="h-5" />
        </Link>
        <h1 className="font-heading text-3xl font-medium">Privacy</h1>
        <p>
          Companies use Farraza to receive job applications. This page says what happens to your data when you apply for
          a job through Farraza.
        </p>
      </header>

      <Section title="What we collect">
        <List>
          <li>Your name, email address and phone number.</li>
          <li>Your answers to the company&apos;s questions.</li>
          <li>
            Your CV and any other files you add. A file is uploaded as soon as you choose it, before you send the
            application. The company sees it only if you send the application with that file in it.
          </li>
          <li>
            The text of your CV. Your browser reads it, and uses it to fill in empty answers for you to check. The text
            is sent to us with your application.
          </li>
          <li>Where you found the job, if the link you followed says so.</li>
        </List>
        <p>
          We also use your internet address to stop one visitor from sending too many requests. We don&apos;t save it
          with your application.
        </p>
      </Section>

      <Section title="Who can see it">
        <p>
          Everyone the company has added to its Farraza team can see your application, your files and the results
          described below. Other companies on Farraza can&apos;t.
        </p>
      </Section>

      <Section title="Your CV is compared with the job automatically">
        <p>
          A company can list what it is looking for in a job. If it did, and the text of your CV can be read, we compare
          the two when you send your application. We may do it again later, for example when the company changes its list.
        </p>
        <p>
          The company sees which points your CV seems to cover and how well it matches. This is only advice for the people
          who read your application, and it can be wrong. It never rejects you or moves your application.
        </p>
      </Section>

      <Section title="Some answers can reject an application automatically">
        <p>
          A company can set rules on the answers to its questions, such as needing a work permit. If an answer breaks a
          rule, your application can be marked for the company to look at, or rejected right away without a person
          reading it first. The form doesn&apos;t tell you when that happens.
        </p>
        <p>
          These rules look only at your answers, never at your CV. The company can see which rule it was, and can still
          bring your application back.
        </p>
      </Section>

      <Section title="Who processes it for us">
        <List>
          <li>
            <strong className="font-medium">Cloudflare</strong> stores your files. It also runs the AI model
            we use to compare your CV with the job. For that, we send it the text of your CV, including any personal
            details in it.{' '}
            <a
              href="https://developers.cloudflare.com/workers-ai/platform/data-usage/"
              className="underline underline-offset-4 transition-colors hover:text-muted-foreground"
            >
              Cloudflare says
            </a>{' '}
            that it doesn&apos;t train AI models on this text, and doesn&apos;t keep it once the comparison is done.
          </li>
          <li>
            <strong className="font-medium">Neon</strong> hosts the database with your application, the text of your CV
            and the results of the comparison.
          </li>
          <li>
            <strong className="font-medium">Google Cloud</strong> and <strong className="font-medium">Vercel</strong> run
            our servers and this website, so your application passes through them.
          </li>
        </List>
      </Section>

      {/* The owner's answers go here: how long data is kept, how to have it deleted, and whom to
      contact. Until then, only what is true of the code: nothing is ever deleted by itself. */}
      <Section title="How long we keep it, and who to contact">
        <p>
          We don&apos;t delete applications or files automatically after a set time. That includes files you uploaded but
          didn&apos;t send.
        </p>
        <p>This page doesn&apos;t name a contact for questions about your data yet.</p>
      </Section>
    </main>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="font-heading text-xl font-medium">{title}</h2>
      {children}
    </section>
  );
}

function List({ children }: { children: ReactNode }) {
  return <ul className="flex list-disc flex-col gap-2 pl-5">{children}</ul>;
}
