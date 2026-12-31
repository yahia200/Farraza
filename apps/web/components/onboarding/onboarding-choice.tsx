'use client';

import { unstable_rethrow } from 'next/navigation';
import { useActionState, useState } from 'react';
import { CheckIcon, CircleAlertIcon, CopyIcon } from 'lucide-react';
import type { CompanyCreationRefusal } from '@repo/shared';
import { checkMembership, createCompany } from '@/app/actions/companies';
import { CompanyCreationRefused } from '@/components/company-creation-refused';
import { CreateCompanyForm } from '@/components/create-company-form';
import { Alert, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
  FieldTitle,
} from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Spinner } from '@/components/ui/spinner';

type Path = 'owner' | 'employee';

/**
 * The whole onboarding step on one page: pick a path, then either name the
 * company or get told how to be added to one. `refusal` is why they may not
 * create one now; joining a team works all the same.
 * Choice cards: https://ui.shadcn.com/docs/components/base/field (Choice Card)
 */
export function OnboardingChoice({
  email,
  refusal,
  onWaitingList,
  contact,
}: {
  email: string;
  refusal: CompanyCreationRefusal | null;
  onWaitingList: boolean;
  contact: string;
}) {
  const [path, setPath] = useState<Path>();

  return (
    <FieldGroup>
      <FieldSet>
        <FieldLegend variant="label" id="path-legend">
          How will you use Farraza?
        </FieldLegend>
        {/*
          aria-labelledby names the group, as in Base UI's radio docs (docs/react/components/radio.md).
          Uncontrolled (no `value`): nothing is selected at first, and Base UI treats
          `value={undefined}` as uncontrolled, so we only listen for changes.
        */}
        <RadioGroup aria-labelledby="path-legend" onValueChange={(value) => setPath(value as Path)}>
          <FieldLabel htmlFor="path-owner">
            <Field orientation="horizontal">
              <RadioGroupItem value="owner" id="path-owner" />
              <FieldContent>
                <FieldTitle>I&apos;m setting up my company</FieldTitle>
                <FieldDescription>Create a workspace and invite your team later.</FieldDescription>
              </FieldContent>
            </Field>
          </FieldLabel>
          <FieldLabel htmlFor="path-employee">
            <Field orientation="horizontal">
              <RadioGroupItem value="employee" id="path-employee" />
              <FieldContent>
                <FieldTitle>I&apos;m joining my team</FieldTitle>
                <FieldDescription>Your company already uses Farraza.</FieldDescription>
              </FieldContent>
            </Field>
          </FieldLabel>
        </RadioGroup>
      </FieldSet>

      {path === 'owner' &&
        (refusal ? (
          <CompanyCreationRefused refusal={refusal} onWaitingList={onWaitingList} email={email} contact={contact} />
        ) : (
          <CreateCompanyForm create={createCompany} />
        ))}
      {path === 'employee' && <JoinInstructions email={email} />}
    </FieldGroup>
  );
}

/**
 * There are no invitations yet: an admin adds people by the email they signed
 * up with (POST /api/companies/:slug/members).
 */
function JoinInstructions({ email }: { email: string }) {
  const [copied, setCopied] = useState(false);
  // useActionState gives the pending flag and the action's returned message:
  // node_modules/next/dist/docs/app/getting-started/mutating-data.md
  const [result, checkAction, checking] = useActionState(async () => {
    try {
      return await checkMembership();
    } catch (error) {
      unstable_rethrow(error); // success is a redirect, which arrives as a thrown error
      // Anything else thrown here would replace the page with the error page.
      return { message: "We couldn't check if you've been added. Check your connection and try again." };
    }
  }, undefined);

  async function copyEmail() {
    await navigator.clipboard.writeText(email);
    setCopied(true);
  }

  return (
    <FieldGroup>
      <Field>
        <FieldLabel htmlFor="your-email">Ask an admin at your company to add you with this email</FieldLabel>
        <div className="flex gap-2">
          <Input id="your-email" value={email} readOnly />
          <Button type="button" variant="ghost" size="icon" onClick={copyEmail} aria-label="Copy email">
            {copied ? <CheckIcon /> : <CopyIcon />}
          </Button>
        </div>
        <FieldDescription>Once they&apos;ve added you, check again to continue.</FieldDescription>
      </Field>

      {result?.message && (
        <Alert variant={'warning'}>
            <CircleAlertIcon data-icon="inline-start" />
          <AlertTitle>
            {result.message}</AlertTitle>
        </Alert>
      )}

      <form action={checkAction}>
        <Button type="submit" variant="outline" className="w-full" disabled={checking}>
          {checking && <Spinner data-icon="inline-start" />}
          Check again
        </Button>
      </form>
    </FieldGroup>
  );
}
