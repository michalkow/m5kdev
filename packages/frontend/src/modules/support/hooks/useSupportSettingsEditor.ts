import { useRef, useState } from "react";
import type { useSupport } from "./useSupport";

type Support = ReturnType<typeof useSupport>;
type Settings = NonNullable<Support["settings"]>;
type Input = Parameters<Support["saveSettings"]>[0];
type General = Omit<Input, "calendar" | "expectedVersion">;

/** Coordinates the two native form drafts against one accepted revision. */
export function useSupportSettingsEditor(
  settings: Settings | undefined,
  save: Support["saveSettings"],
  refresh?: Support["refreshSettings"]
) {
  const accepted = useRef(settings);
  const [reconciliation, setReconciliation] = useState<"editing" | "conflict" | "review">(
    "editing"
  );
  const busy = useRef(false);
  const [isSaving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!accepted.current) accepted.current = settings;
  if (accepted.current && settings && settings.workingLocale !== accepted.current.workingLocale)
    accepted.current = { ...accepted.current, workingLocale: settings.workingLocale };
  // Background refetches must not advance the revision underneath native form
  // values. Only an accepted save or explicit reconciliation advances it.

  const submit = async (patch: General | { calendar: Input["calendar"] }) => {
    const current = accepted.current;
    if (!current || busy.current || reconciliation !== "editing") return false;
    busy.current = true;
    setSaving(true);
    setError(null);
    try {
      const saved = await save({ ...current, ...patch, expectedVersion: current.version });
      accepted.current = { ...saved, workingLocale: current.workingLocale };
      return true;
    } catch (failure) {
      if (
        typeof failure === "object" &&
        failure !== null &&
        "data" in failure &&
        typeof failure.data === "object" &&
        failure.data !== null &&
        "code" in failure.data &&
        failure.data.code === "CONFLICT"
      )
        setReconciliation("conflict");
      setError(failure instanceof Error ? failure.message : String(failure));
      return false;
    } finally {
      busy.current = false;
      setSaving(false);
    }
  };
  return {
    reconciliation,
    refresh: async () => {
      if (!refresh || busy.current) return false;
      busy.current = true;
      setSaving(true);
      setError(null);
      try {
        const latest = await refresh();
        if (!latest) return false;
        accepted.current = latest;
        setReconciliation("review");
        return true;
      } catch (failure) {
        setError(failure instanceof Error ? failure.message : String(failure));
        return false;
      } finally {
        busy.current = false;
        setSaving(false);
      }
    },
    keepEdits: () => {
      setError(null);
      setReconciliation("editing");
    },
    accepted: accepted.current,
    isSaving,
    error,
    saveGeneral: (input: General) => submit(input),
    saveCalendar: (calendar: Input["calendar"]) => submit({ calendar }),
  };
}
