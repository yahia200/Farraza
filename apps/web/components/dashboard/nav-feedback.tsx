'use client';

import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { MessageSquareIcon } from 'lucide-react';
import { sendFeedbackSchema, type SendFeedbackInput } from '@repo/shared';
import { sendFeedback, type SendFeedbackResult } from '@/app/actions/feedback';
import { applyActionFailure } from '@/components/forms/apply-action-failure';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field';
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem } from '@/components/ui/sidebar';
import { Spinner } from '@/components/ui/spinner';
import { Textarea } from '@/components/ui/textarea';
import { toast } from '@/components/ui/toast';
import { callFailedMessage } from '@/lib/action-failure';

/**
 * "Send feedback": same Dialog + form pattern as `NewJobDialog`. The message is stored for Farraza to read.
 * Its badge is what says in the dashboard that this is a beta. The collapsed sidebar has no room for it.
 */
export function NavFeedback() {
  const [open, setOpen] = useState(false);
  const [formError, setFormError] = useState<string>();
  const form = useForm<SendFeedbackInput>({
    resolver: zodResolver(sendFeedbackSchema),
    defaultValues: { message: '' },
  });

  function onOpenChange(next: boolean) {
    setOpen(next);
    if (!next) {
      form.reset();
      setFormError(undefined);
    }
  }

  async function onSubmit({ message }: SendFeedbackInput) {
    setFormError(undefined);
    let result: SendFeedbackResult;
    try {
      // Read here and not with `usePathname()`, which suspends on pages with a dynamic segment, and the
      // sidebar's frame must stay outside <Suspense> (app/api-reference/functions/use-pathname.md,
      // "Cache Components"). It has no query, so what someone searched or filtered for isn't sent.
      result = await sendFeedback({ message, page: window.location.pathname });
    } catch (error) {
      result = { formError: callFailedMessage(error) };
    }
    if (result.ok) {
      onOpenChange(false);
      toast.add({ type: 'success', title: 'Feedback sent', description: 'Thank you for helping us improve Farraza.' });
      return;
    }
    setFormError(applyActionFailure(form, result));
  }

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <Dialog open={open} onOpenChange={onOpenChange}>
          <DialogTrigger render={<SidebarMenuButton tooltip="Send feedback" />}>
            <MessageSquareIcon />
            {/* The menu button truncates only its last span, which is the badge. */}
            <span className="truncate">Send feedback</span>
            {/* Not `secondary`: that is almost the button's hover colour. */}
            <Badge variant="outline" className="ml-auto group-data-[collapsible=icon]:hidden">
              Beta
            </Badge>
          </DialogTrigger>
          <DialogContent>
            <form onSubmit={form.handleSubmit(onSubmit)} noValidate>
              <DialogHeader>
                <DialogTitle>Send feedback</DialogTitle>
                <DialogDescription>Tell us what isn&apos;t working or what you&apos;d like to see.</DialogDescription>
              </DialogHeader>
              <FieldGroup className="py-4">
                {formError && (
                  <Alert variant="destructive">
                    <AlertDescription>{formError}</AlertDescription>
                  </Alert>
                )}
                <Controller
                  name="message"
                  control={form.control}
                  render={({ field, fieldState }) => (
                    <Field data-invalid={fieldState.invalid}>
                      <FieldLabel htmlFor="feedback-message">Your feedback</FieldLabel>
                      <Textarea
                        {...field}
                        id="feedback-message"
                        // It grows with its text (`field-sizing-content`, which ignores `rows`), so `min-h` sets the
                        // empty height. Capped as in `NewJobDialog`, because the dialog doesn't scroll.
                        className="max-h-[40svh] min-h-28"
                        autoFocus
                        aria-invalid={fieldState.invalid}
                      />
                      {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                    </Field>
                  )}
                />
              </FieldGroup>
              <DialogFooter>
                <Button type="submit" disabled={form.formState.isSubmitting}>
                  {form.formState.isSubmitting && <Spinner data-icon="inline-start" />}
                  Send
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
