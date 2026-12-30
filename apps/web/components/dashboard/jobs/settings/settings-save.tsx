'use client';

import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { CheckIcon, XIcon } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { toast } from '@/components/ui/toast';

/** The sections of the job's Settings tab, in the order they are saved and shown. */
const SECTIONS = ['screening rules', 'requirements', 'rating criteria'] as const;
type SectionName = (typeof SECTIONS)[number];

interface SectionHandlers {
  /** Saves the section's draft. Resolves to what went wrong, or undefined once it is saved. */
  save: () => Promise<string | undefined>;
  discard: () => void;
}

interface SettingsSave {
  register: (name: SectionName, handlers: SectionHandlers) => () => void;
  report: (name: SectionName, dirty: boolean) => void;
  saving: boolean;
}

const SettingsSaveContext = createContext<SettingsSave | null>(null);

/**
 * One Save button for the whole Settings tab. Each section keeps its own draft and joins with
 * `useSettingsSection`; Save runs the changed sections one after another, each through its own Server
 * Action. They are separate API calls, so one can fail while the others are saved: the failed section
 * keeps its draft and errors, and the button stays enabled.
 */
export function SettingsSaveProvider({ children }: { children: React.ReactNode }) {
  const handlers = useRef(new Map<SectionName, SectionHandlers>());
  const [dirty, setDirty] = useState<ReadonlySet<SectionName>>(new Set());
  const [saving, startTransition] = useTransition();
  const reduceMotion = useReducedMotion();
  const changed = dirty.size > 0;
  // While saving, each saved section stops being dirty, so `changed` alone would flip the label early.
  const label = changed || saving ? 'Save changes' : 'No changes';

  const register = useCallback((name: SectionName, section: SectionHandlers) => {
    handlers.current.set(name, section);
    return () => {
      handlers.current.delete(name);
    };
  }, []);

  const report = useCallback((name: SectionName, isDirty: boolean) => {
    setDirty((current) => {
      if (current.has(name) === isDirty) return current;
      const next = new Set(current);
      if (isDirty) next.add(name);
      else next.delete(name);
      return next;
    });
  }, []);

  const value = useMemo(() => ({ register, report, saving }), [register, report, saving]);

  function save() {
    startTransition(async () => {
      let failed = false;
      for (const name of SECTIONS.filter((section) => dirty.has(section))) {
        const problem = await handlers.current.get(name)?.save();
        if (problem !== undefined) {
          failed = true;
          toast.add({ type: 'error', title: `Couldn't save the ${name}`, description: problem });
        }
      }
      if (!failed) toast.add({ type: 'success', title: 'Settings saved' });
    });
  }

  function discard() {
    for (const name of dirty) handlers.current.get(name)?.discard();
  }

  const motionProps = reduceMotion
    ? {}
    : {
        // Animate UI's panel timings: in 300 ms, out 150 ms, a 12 px shift, `ease.out` (dist/utils/motion).
        initial: { opacity: 0, y: 12 },
        animate: { opacity: 1, y: 0, transition: { duration: 0.3, ease: [0.23, 1, 0.32, 1] as const } },
        exit: { opacity: 0, y: 12, transition: { duration: 0.15, ease: [0.4, 0, 1, 1] as const } },
      };

  return (
    <SettingsSaveContext.Provider value={value}>
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-10 xl:max-w-480">
        {children}
        {/* Buttons on the left: the toasts sit bottom right and would cover them. */}
        <div className="sticky bottom-0 z-10 flex flex-wrap items-center gap-2 border-t bg-background py-3">
          {/* No tooltip for why it is disabled: the label says it. */}
          <Button onClick={save} disabled={!changed || saving}>
            {saving ? <Spinner data-icon="inline-start" /> : <CheckIcon data-icon="inline-start" />}
            {/* Both labels share one grid cell with the longer one, so the button keeps its width. */}
            <span className="grid justify-items-center *:col-start-1 *:row-start-1">
              <span className="invisible" aria-hidden="true">
                Save changes
              </span>
              <AnimatePresence initial={false}>
                <motion.span key={label} {...motionProps}>
                  {label}
                </motion.span>
              </AnimatePresence>
            </span>
          </Button>
          <AnimatePresence initial={false}>
            {changed && !saving && (
              <motion.div key="discard" {...motionProps}>
                <Button variant="ghost" onClick={discard}>
                  <XIcon data-icon="inline-start" />
                  Discard changes
                </Button>
              </motion.div>
            )}
          </AnimatePresence>
          <p role="status" className="text-sm text-muted-foreground">
            {changed ? 'Unsaved changes' : ''}
          </p>
        </div>
      </div>
    </SettingsSaveContext.Provider>
  );
}

/**
 * Joins a section to the Settings tab's one Save button. Returns `saving`, true while the button's save
 * runs, so the section can lock its controls.
 */
export function useSettingsSection(name: SectionName, { dirty, save, discard }: SectionHandlers & { dirty: boolean }) {
  const context = useContext(SettingsSaveContext);
  if (!context) throw new Error('useSettingsSection needs a SettingsSaveProvider.');
  const { register, report, saving } = context;

  // Every render, so the button always saves the newest draft.
  useEffect(() => register(name, { save, discard }));

  useEffect(() => {
    report(name, dirty);
    return () => report(name, false);
  }, [name, dirty, report]);

  return { saving };
}
