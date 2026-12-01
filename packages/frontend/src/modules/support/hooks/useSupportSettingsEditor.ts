import { useRef, useState } from "react";
import type { useSupport } from "./useSupport";

type Support = ReturnType<typeof useSupport>;
type Settings = NonNullable<Support["settings"]>;
type Input = Parameters<Support["saveSettings"]>[0];
type General = Omit<Input, "calendar" | "expectedVersion">;

/** Coordinates the two native form drafts against one accepted revision. */
export function useSupportSettingsEditor(
  settings: Settings | undefined,
  save: Support["saveSettings"]
) {
  const accepted = useRef(settings);
  const busy = useRef(false);
  const [isSaving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Native forms retain their drafts; this module owns when a snapshot may replace them.
  const dirty = useRef({ general: false, calendar: false });
  if (!accepted.current) accepted.current = settings;
  if (
    settings &&
    settings.version > (accepted.current?.version ?? -1) &&
    !dirty.current.general &&
    !dirty.current.calendar &&
    !busy.current
  ) {
    accepted.current = settings;
  }

  const submit = async (
    section: "general" | "calendar",
    patch: General | { calendar: Input["calendar"] }
  ) => {
    const current = accepted.current;
    if (!current || busy.current) return false;
    busy.current = true;
    setSaving(true);
    setError(null);
    try {
      const saved = await save({ ...current, ...patch, expectedVersion: current.version });
      accepted.current = { ...saved, workingLocale: current.workingLocale };
      dirty.current[section] = false;
      return true;
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
      return false;
    } finally {
      busy.current = false;
      setSaving(false);
    }
  };
  return {
    accepted: accepted.current,
    isSaving,
    error,
    edit: (section: "general" | "calendar") => {
      dirty.current[section] = true;
    },
    saveGeneral: (input: General) => submit("general", input),
    saveCalendar: (calendar: Input["calendar"]) => submit("calendar", { calendar }),
  };
}
