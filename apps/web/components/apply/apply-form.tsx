"use client";

import { useId, useMemo, useRef, useState, type FormEvent } from "react";
import {
  Controller,
  useForm,
  type FieldErrors,
  type Path,
} from "react-hook-form";
import { ArrowRightIcon, CircleCheckIcon } from "lucide-react";
import {
  filesOf,
  filesToUpload,
  withRealFileIds,
  type CvMode,
  type FieldError,
  type PublicFormField,
} from "@repo/shared";
import type { QuestionnaireItemDefinition } from "@shadcn/react/questionnaire";
import { submitApplication } from "@/app/actions/applications";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  Questionnaire,
  QuestionnaireActions,
  QuestionnaireDescription,
  QuestionnaireError,
  QuestionnaireInput,
  QuestionnaireItem,
  QuestionnaireNext,
  QuestionnairePrevious,
  QuestionnaireProgress,
  QuestionnaireSkip,
  QuestionnaireSubmit,
  QuestionnaireTitle,
} from "@/components/ui/questionnaire";
import { Spinner } from "@/components/ui/spinner";
import {
  applyResolver,
  compactAnswers,
  emptyValues,
  isLockedOption,
  type AnswerInput,
  type ApplyValues,
} from "./apply-values";
import { AttachmentStep } from "./attachment-step";
import { CvStep } from "./cv-step";
import { SendProgress } from "./send-progress";
import { useCvAutofill } from "./use-cv-autofill";
import { useFileUploads } from "./use-file-uploads";
import { usePickedFiles, type PickedUpload } from "./use-picked-files";
import { GroupStep } from "./group-step";
import { QuestionStep } from "./question-step";
import type { PublicJob } from "@/lib/public-jobs";

/** The applicant's details, asked first, one per step. */
const CONTACT_STEPS = [
  {
    name: "name",
    title: "What's your full name?",
    empty: "Enter your full name.",
    type: "text",
    autoComplete: "name",
  },
  {
    name: "email",
    title: "What's your email address?",
    description: "We'll use it to contact you about this job.",
    empty: "Enter your email address.",
    type: "email",
    autoComplete: "email",
  },
  {
    name: "phone",
    title: "What's your phone number?",
    // Numbers without a country code are read as Egyptian (DEFAULT_PHONE_COUNTRY in @repo/shared).
    description:
      "For example 0100 123 4567, or +20 100 123 4567 from outside Egypt.",
    empty: "Enter your phone number.",
    type: "tel",
    autoComplete: "tel",
  },
] as const;

type ContactName = (typeof CONTACT_STEPS)[number]["name"];
const CONTACT_NAMES: readonly string[] = CONTACT_STEPS.map((step) => step.name);

/**
 * The CV step, first when the job asks for a CV. Named like the API's request property, so a
 * server error with the path `cvFileId` finds its step.
 */
const CV_STEP = "cvFileId";

/** A step's name is the CV, a contact field or a question key; this is where its value lives in the form. */
const pathFor = (step: string) =>
  (step === CV_STEP || CONTACT_NAMES.includes(step)
    ? step
    : `answers.${step}`) as Path<ApplyValues>;

/** The step a picked file is the answer of. */
const stepOfFile = ({ target }: PickedUpload) =>
  target.purpose === "cv" ? CV_STEP : target.fieldKey;

const hasError = (errors: FieldErrors<ApplyValues>, step: string) =>
  Boolean(
    step === CV_STEP
      ? errors.cvFileId
      : CONTACT_NAMES.includes(step)
        ? errors[step as ContactName]
        : errors.answers?.[step],
  );

/** A callback ref defined once, so React calls it only when the element mounts. */
const focusOnMount = (element: HTMLElement | null) => element?.focus();

/**
 * The public application form, one question per screen (shadcn Questionnaire:
 * https://ui.shadcn.com/docs/components/base/questionnaire, API:
 * https://ui.shadcn.com/docs/react/questionnaire).
 *
 * React Hook Form owns the answers and validates them with the API's own rules
 * (apply-values.ts). The questionnaire is controlled (`item`/`onItemChange`):
 * moving forward first checks the current step, and errors from the server
 * send the applicant back to the step that needs fixing.
 */
export function ApplyForm({
  company,
  jobSlug,
  jobTitle,
  jobDescription,
  cvMode: loadedCvMode,
  fields: loadedFields,
  source,
}: {
  company: PublicJob["company"];
  jobSlug: string;
  jobTitle: string;
  jobDescription?: string | null;
  /** Whether the form asks for a CV: off hides the step, required stops the applicant without one. */
  cvMode: CvMode;
  fields: PublicFormField[];
  /** utm_source from the link; sent only if it's usable (see the Server Action). */
  source?: string;
}) {
  // Unique ids even if two apply pages stay mounted (Next keeps recent pages alive).
  const idPrefix = useId();
  // Optional steps that a newer published form requires (applySendErrors). The page takes that over,
  // or the questionnaire would hide the error of a step that was skipped.
  const [nowRequired, setNowRequired] = useState<string[]>([]);
  const cvMode = nowRequired.includes(CV_STEP) ? "required" : loadedCvMode;
  const fields = useMemo(
    () =>
      loadedFields.map((field) =>
        nowRequired.includes(field.key) ? { ...field, required: true } : field,
      ),
    [loadedFields, nowRequired],
  );
  const resolver = useMemo(() => applyResolver(fields, cvMode), [fields, cvMode]);
  const form = useForm<ApplyValues>({
    resolver,
    defaultValues: emptyValues(fields),
  });
  // CV autofill: reads the CV once it is picked and fills empty values (use-cv-autofill.ts).
  const autofill = useCvAutofill(form, fields);
  const pickedFiles = usePickedFiles();
  const uploads = useFileUploads({ companySlug: company.slug, jobSlug, pickedFiles });
  // From pressing Send until its outcome. A state, not a transition: updates made in a transition's
  // action only show when it ends, and the progress has to show meanwhile.
  const [pending, setPending] = useState(false);
  // The same for a second press that comes before `pending` is drawn.
  const sendRunning = useRef(false);
  const [formError, setFormError] = useState<string>();
  const [sent, setSent] = useState(false);
  const [started, setStarted] = useState(false);
  // The file questions whose picked file is being made ready (a smaller image, the length of a video).
  // While any is, the form can't be left, skipped or submitted. A list rather than a flag, so each
  // upload control only reports its own.
  const [preparingSteps, setPreparingSteps] = useState<string[]>([]);
  const preparing = preparingSteps.length > 0;
  function setStepPreparing(step: string, busy: boolean) {
    setPreparingSteps((current) =>
      busy
        ? current.includes(step)
          ? current
          : [...current, step]
        : current.includes(step)
          ? current.filter((name) => name !== step)
          : current,
    );
  }

  // Multiple-choice options locked at their question's limit, as a string of ids.
  // Updated in answer() (every change goes through it) rather than by watching all
  // answers here: a watch re-renders the whole questionnaire on every keystroke,
  // which made it re-register its steps in a loop. A string state only re-renders
  // when the locks actually change.
  const [lockedOptions, setLockedOptions] = useState("");

  // Step order and what the questionnaire needs to know about each step
  // (server rendering, progress, and letter shortcuts for the choices). It must
  // agree with what the steps render, including which choices are disabled.
  const steps = useMemo<QuestionnaireItemDefinition[]>(
    () => [
      ...(cvMode === "off"
        ? []
        : [{ name: CV_STEP, required: cvMode === "required" }]),
      ...CONTACT_STEPS.map((step) => ({ name: step.name, required: true })),
      ...fields.map((field) => ({
        name: field.key,
        required: field.required,
        choices:
          field.type === "single_select" || field.type === "multi_select"
            ? field.config.options.map((option) =>
                // Only add `disabled` when true: with @shadcn/react 0.3.1, listing
                // `disabled: false` on every option made the page loop on load
                // ("Maximum update depth exceeded"), seen in the browser.
                lockedOptions.split(",").includes(option.id)
                  ? { value: option.id, disabled: true }
                  : { value: option.id },
              )
            : field.type === "yes_no"
              ? [{ value: "true" }, { value: "false" }]
              : undefined,
      })),
    ],
    [cvMode, fields, lockedOptions],
  );
  const order = useMemo(() => steps.map((step) => step.name), [steps]);
  const [item, setItem] = useState(order[0]!);

  /** Moving forward checks the current step with our rules; moving back is always allowed. */
  async function changeStep(next: string) {
    if (preparing) {
      return;
    }
    if (
      order.indexOf(next) > order.indexOf(item) &&
      !(await form.trigger(pathFor(item)))
    ) {
      return;
    }
    setItem(next);
  }

  /** Every answer goes through here, so a step showing an error re-checks as it's fixed. */
  function answer(path: Path<ApplyValues>, value: AnswerInput) {
    // The applicant's own change: that value is no longer an untouched CV suggestion.
    autofill.touch(path, value);
    form.setValue(path, value, { shouldDirty: true });
    const answers = form.getValues("answers");
    setLockedOptions(
      fields
        .flatMap((field) =>
          field.type === "multi_select"
            ? field.config.options.filter((option) =>
                isLockedOption(field, answers[field.key], option.id),
              )
            : [],
        )
        .map((option) => option.id)
        .join(","),
    );
    if (form.getFieldState(path).invalid) {
      void form.trigger(path);
    }
  }

  /**
   * The step an error path belongs to: the path itself, except inside a repeating group, whose
   * errors are `<group key>.<card>.<question key>` and belong to the group's one step.
   */
  function stepOf(path: string) {
    const head = path.split(".")[0]!;
    return fields.some(
      (field) => field.key === head && field.type === "repeating_group",
    )
      ? head
      : path;
  }

  /** Opens the first step that has an error (handleSubmit's onInvalid). */
  function showFirstError(errors: FieldErrors<ApplyValues>) {
    const first = order.find((step) => hasError(errors, step));
    if (first) {
      setItem(first);
    }
  }

  /** Puts errors found at Send, mostly the server's, on their steps; anything else is shown by the buttons. */
  function applySendErrors(errors: FieldError[]) {
    // Refused without an answer: the step must be required now.
    const { cvFileId, answers } = form.getValues();
    const answered = compactAnswers(answers, fields);
    const unanswered = errors
      .map(({ path }) => path)
      .filter((path) => (path === CV_STEP ? !cvFileId : order.includes(path) && !(path in answered)));
    if (unanswered.length > 0) {
      setNowRequired((current) => [...current, ...unanswered]);
    }

    for (const { path, message } of errors) {
      const step = stepOf(path);
      if (path === CV_STEP) {
        // This file can't be sent, so it no longer counts: the step asks for it again.
        if (cvFileId) pickedFiles.remove(cvFileId);
        form.setValue("cvFileId", null);
      } else if (fields.some((field) => field.key === path && field.type === "file")) {
        const id = answers[path];
        if (typeof id === "string") pickedFiles.remove(id);
        form.setValue(`answers.${path}`, null);
      }
      if (order.includes(step)) {
        // A group's path goes on past the step (`<group>.<card>.<question>`), down to the input.
        form.setError(`${pathFor(step)}${path.slice(step.length)}` as Path<ApplyValues>, {
          type: "server",
          message,
        });
      } else {
        // For example a question that was removed while they were filling the form in.
        setFormError(message);
      }
    }
    const first = order.find((step) =>
      errors.some((error) => stepOf(error.path) === step),
    );
    if (first) {
      setItem(first);
    }
  }

  /**
   * Sends the application as it was when Send was pressed: uploads the files that have no real id yet,
   * then submits. `values` is React Hook Form's own copy, and the files are read before anything that
   * waits, so nothing that happens meanwhile changes what is sent.
   */
  async function sendApplication(values: ApplyValues) {
    setFormError(undefined);
    const application = {
      cvFileId: cvMode === "off" ? undefined : (values.cvFileId ?? undefined),
      answers: compactAnswers(values.answers, fields),
    };
    // A read still running when Send is pressed, or one more read of a CV whose reader failed, gets
    // 5 s from now, and longer only while the uploads take longer anyway; without a text by then the
    // CV goes as `failed` (use-cv-autofill.ts), so the applicant is never stuck behind a slow reader.
    const cvText = application.cvFileId ? autofill.cvTextForSubmit() : undefined;

    const picked = pickedFiles.list();
    const files = filesOf(application, fields, picked);
    if (files.length > 0) {
      const outcome = await uploads.upload(files, filesToUpload(application, fields, picked));
      if (outcome.kind === "back") {
        // To the first file that failed, or to where Send was pressed. The reason is on the file itself
        // (`failure`), not an error of the step: the questionnaire lets nobody past a step with an
        // error before its answer changes, and here the next Send tries the same file again.
        const failed = filesOf(application, fields, pickedFiles.list()).find(({ failure }) => failure);
        if (failed) setItem(stepOfFile(failed));
        return;
      }
      if (outcome.kind === "refused") {
        setFormError(outcome.message);
        return;
      }
      if (outcome.kind === "gone") {
        applySendErrors(
          outcome.files.map((file) => ({
            path: stepOfFile(file),
            message:
              "Your file was moved, changed or deleted after you picked it. Pick it again.",
          })),
        );
        return;
      }
    }

    const real = withRealFileIds(application, fields, pickedFiles.list());
    if (!real.ok) {
      applySendErrors(real.errors);
      return;
    }
    const result = await submitApplication(company.slug, jobSlug, {
      name: values.name,
      email: values.email,
      phone: values.phone,
      cvFileId: real.cvFileId,
      answers: real.answers,
      cvText: (await cvText?.()) ?? undefined,
      website: values.website,
      source,
    });
    if (result.ok) {
      setSent(true);
      return;
    }
    if (result.fieldErrors) {
      applySendErrors(result.fieldErrors);
    }
    if (result.formError) {
      setFormError(result.formError);
    }
  }

  /**
   * Skip on a file question whose upload failed leaves it without the file, or the next Send would try
   * that file again. Any other picked file stays. The questionnaire calls this before it skips, which
   * on the last step submits at once.
   */
  function dropFailedFile() {
    const failed = pickedFiles.list().find((file) => file.failure && stepOfFile(file) === item);
    if (!failed) return;
    pickedFiles.remove(failed.id);
    answer(pathFor(item), null);
    if (item === CV_STEP) autofill.pick(null);
  }

  /**
   * Every press of Send. In the capture phase, because the questionnaire checks its steps first and
   * doesn't call `onSubmit` when a required one has no answer.
   */
  function onSendPressed() {
    if (!sendRunning.current && !preparing) autofill.stopFilling();
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    if (sendRunning.current || preparing) {
      event.preventDefault();
      return;
    }
    void form.handleSubmit(async (values) => {
      sendRunning.current = true;
      setPending(true);
      try {
        await sendApplication(values);
      } catch {
        // The action returns API failures, but a dropped connection or a server error still throws.
        setFormError(
          "We couldn't send your application. Check your connection and try again.",
        );
      } finally {
        sendRunning.current = false;
        setPending(false);
        uploads.close();
      }
    }, showFirstError)(event);
  }

  if (sent) {
    return (
      <Card className="w-full">
        {cardHeader()}
        <CardContent>
          <Empty className="border">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <CircleCheckIcon />
              </EmptyMedia>
              {/* Focused when it appears, so it's in view and screen readers announce it. */}
              <EmptyTitle
                ref={focusOnMount}
                tabIndex={-1}
                className="outline-none"
              >
                Application sent
              </EmptyTitle>
              <EmptyDescription>
                Thanks, {company.name} received your application for {jobTitle}.
                They&apos;ll contact you by email.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        </CardContent>
      </Card>
    );
  }

  function cardHeader() {
    return (
      <CardHeader>
        {/* The company row is the public company page's header, so the two pages read as one site. */}
        <div className="flex items-center gap-2">
          <Avatar>
            {company.logoUrl ? (
              <AvatarImage src={company.logoUrl} alt="" />
            ) : null}
            <AvatarFallback>
              {company.name.slice(0, 2).toUpperCase()}
            </AvatarFallback>
          </Avatar>
          <span className="font-heading text-lg font-medium">
            {company.name}
          </span>
        </div>
        <CardTitle>{jobTitle}</CardTitle>
        {jobDescription && (
          <CardDescription className="whitespace-pre-line">
            {jobDescription}
          </CardDescription>
        )}
      </CardHeader>
    );
  }

  if (!started) {
    return (
      <Card className="w-full">
        {cardHeader()}
        <CardFooter>
          <Button type="button" onClick={() => setStarted(true)}>
            Apply now
            <ArrowRightIcon />
          </Button>
        </CardFooter>
      </Card>
    );
  }

  return (
    <Card className="w-full">
      {cardHeader()}
      <CardContent className="pt-(--card-spacing)">
        <SendProgress uploads={uploads}>
          <Questionnaire
            items={steps}
            item={item}
            onItemChange={(next) => void changeStep(next)}
            shortcuts="letters"
            onSubmitCapture={onSendPressed}
            onSubmit={onSubmit}
            // If someone submits before the JavaScript has loaded, the browser's
            // default GET would put their name, email and phone in the URL.
            method="post"
          >
            <QuestionnaireProgress />

            {cvMode !== "off" && (
              <Controller
                name="cvFileId"
                control={form.control}
                render={({ field, fieldState }) => (
                  <CvStep
                    pickedFiles={pickedFiles}
                    required={cvMode === "required"}
                    value={field.value}
                    error={fieldState.error?.message}
                    onChange={(id) => answer("cvFileId", id)}
                    onPick={autofill.pick}
                    filledCount={autofill.filled}
                  />
                )}
              />
            )}

            {CONTACT_STEPS.map((step) => (
              <Controller
                key={step.name}
                name={step.name}
                control={form.control}
                render={({ field, fieldState }) => (
                  <QuestionnaireItem
                    name={step.name}
                    required
                    invalid={fieldState.invalid}
                  >
                    <QuestionnaireTitle>{step.title}</QuestionnaireTitle>
                    {"description" in step && (
                      <QuestionnaireDescription>
                        {step.description}
                      </QuestionnaireDescription>
                    )}
                    <QuestionnaireInput
                      ref={field.ref}
                      type={step.type}
                      autoComplete={step.autoComplete}
                      aria-label={step.title}
                      value={field.value}
                      onChange={(event) => answer(step.name, event.target.value)}
                      onBlur={field.onBlur}
                    />
                    {/* The questionnaire's own "required" message talks about choosing, so text
                    steps bring their own; our rules' messages take over once they run. */}
                    <QuestionnaireError>
                      {fieldState.error?.message ?? step.empty}
                    </QuestionnaireError>
                  </QuestionnaireItem>
                )}
              />
            ))}

            {fields.map((field) =>
              field.type === "file" ? (
                <AttachmentStep
                  key={field.key}
                  form={form}
                  field={field}
                  pickedFiles={pickedFiles}
                  onAnswer={answer}
                  onBusyChange={(busy) => setStepPreparing(field.key, busy)}
                />
              ) : field.type === "repeating_group" ? (
                <GroupStep
                  key={field.key}
                  form={form}
                  field={field}
                  onAnswer={answer}
                />
              ) : (
                <QuestionStep
                  key={field.key}
                  form={form}
                  field={field}
                  onAnswer={answer}
                />
              ),
            )}

            {/* Honeypot. People never see it, so it stays empty; bots that fill in every
            input give themselves away, and the API quietly drops their application.
            Off-screen rather than type="hidden" (which bots skip), hidden from screen
            readers and the Tab key, and named so autofill is unlikely to touch it. */}
            <div
              aria-hidden="true"
              className="absolute left-[-10000px] size-px overflow-hidden"
            >
              <Controller
                name="website"
                control={form.control}
                render={({ field }) => (
                  <>
                    <label htmlFor={`${idPrefix}-hp`}>
                      Leave this field empty
                    </label>
                    <input
                      id={`${idPrefix}-hp`}
                      name="farraza-hp"
                      type="text"
                      tabIndex={-1}
                      autoComplete="off"
                      value={field.value}
                      onChange={field.onChange}
                    />
                  </>
                )}
              />
            </div>

            {formError && (
              <Alert variant="destructive">
                <AlertDescription>{formError}</AlertDescription>
              </Alert>
            )}

            <QuestionnaireActions>
              <QuestionnairePrevious />
              <QuestionnaireSkip disabled={preparing} onClick={dropFailedFile} />
              <QuestionnaireNext disabled={preparing} />
              <QuestionnaireSubmit disabled={pending || preparing}>
                {pending && <Spinner data-icon="inline-start" />}
                Send application
              </QuestionnaireSubmit>
            </QuestionnaireActions>
          </Questionnaire>
        </SendProgress>
      </CardContent>
    </Card>
  );
}
