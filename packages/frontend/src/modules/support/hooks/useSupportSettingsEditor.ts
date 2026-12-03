import { useRef, useState } from "react";
import type { useSupport } from "./useSupport";

type Support = ReturnType<typeof useSupport>;
type Settings = NonNullable<Support["settings"]>;
type Input = Parameters<Support["saveSettings"]>[0];
type General = Omit<Settings, "calendar" | "version" | "locales" | "workingLocale">;

/** Coordinates the two native form drafts against one accepted revision. */
export function useSupportSettingsEditor(
  settings: Settings | undefined,
  save: Support["saveSettings"],
  refresh?: Support["refreshSettings"],
  initialDraft?: Settings
) {
  const accepted = useRef(settings);
  const drafts = useRef<{ general?: General; calendar?: Input["calendar"] }>({
    general: initialDraft ? generalSettings(initialDraft) : undefined,
    calendar: initialDraft?.calendar,
  });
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
    if ("calendar" in patch) drafts.current.calendar = patch.calendar;
    else drafts.current.general = patch;
    busy.current = true;
    setSaving(true);
    setError(null);
    try {
      const saved = await save({ ...current, ...patch, expectedVersion: current.version });
      accepted.current = { ...saved, workingLocale: current.workingLocale };
      if ("calendar" in patch && drafts.current.calendar === patch.calendar)
        drafts.current.calendar = undefined;
      if (!("calendar" in patch) && drafts.current.general === patch)
        drafts.current.general = undefined;
      if (drafts.current.general)
        drafts.current.general = rebaseGeneral(
          generalSettings(current),
          drafts.current.general,
          generalSettings(saved)
        );
      if (drafts.current.calendar !== undefined)
        drafts.current.calendar = rebaseCalendar(
          current.calendar,
          drafts.current.calendar,
          saved.calendar
        );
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
  const getDraftSettings = () =>
    accepted.current
      ? {
          ...accepted.current,
          ...drafts.current.general,
          ...(drafts.current.calendar !== undefined ? { calendar: drafts.current.calendar } : {}),
        }
      : undefined;
  return {
    reconciliation,
    draftSettings: getDraftSettings(),
    getDraftSettings,
    editGeneral: (draft: General) => {
      if (reconciliation !== "editing") return;
      drafts.current.general = draft;
    },
    editCalendar: (draft: Input["calendar"]) => {
      if (reconciliation !== "editing") return;
      drafts.current.calendar = draft;
    },
    refresh: async () => {
      if (!refresh || busy.current) return false;
      busy.current = true;
      setSaving(true);
      setError(null);
      try {
        const latest = await refresh();
        if (!latest) return false;
        const previous = accepted.current;
        if (previous && drafts.current.general)
          drafts.current.general = rebaseGeneral(
            generalSettings(previous),
            drafts.current.general,
            generalSettings(latest)
          );
        if (previous && drafts.current.calendar !== undefined)
          drafts.current.calendar = rebaseCalendar(
            previous.calendar,
            drafts.current.calendar,
            latest.calendar
          );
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

function generalSettings(settings: Settings): General {
  const {
    nativeLocales,
    fallbackLocale,
    translation,
    ai,
    inactivityDays,
    csatEnabled,
    replyExpectation,
    aiHandoffMessages,
  } = settings;
  return {
    nativeLocales,
    fallbackLocale,
    translation,
    ai,
    inactivityDays,
    csatEnabled,
    replyExpectation,
    aiHandoffMessages,
  };
}
const changed = (before: unknown, after: unknown) =>
  JSON.stringify(before) !== JSON.stringify(after);
function rebaseGeneral(base: General, draft: General, saved: General): General {
  let result = { ...saved };
  for (const key of [
    "nativeLocales",
    "fallbackLocale",
    "inactivityDays",
    "csatEnabled",
    "replyExpectation",
  ] as const)
    if (changed(base[key], draft[key])) result = { ...result, [key]: draft[key] };
  const messages = { ...saved.aiHandoffMessages };
  for (const locale of new Set([
    ...Object.keys(base.aiHandoffMessages),
    ...Object.keys(draft.aiHandoffMessages),
  ])) {
    if (base.aiHandoffMessages[locale] === draft.aiHandoffMessages[locale]) continue;
    const body = draft.aiHandoffMessages[locale];
    if (body === undefined) delete messages[locale];
    else messages[locale] = body;
  }
  result.aiHandoffMessages = messages;
  for (const key of ["ai", "translation"] as const) {
    const feature = draft[key];
    if (base[key].enabled !== feature.enabled) result[key] = feature;
    else if (feature.budget && base[key].budget && saved[key].budget) {
      let budget = { ...saved[key].budget };
      for (const limit of [
        "monthlyCalls",
        "dailyUserCalls",
        "maxInputCharacters",
        "maxOutputCharacters",
        "concurrency",
        "attempts",
        "timeoutMs",
      ] as const)
        if (feature.budget[limit] !== base[key].budget[limit])
          budget = { ...budget, [limit]: feature.budget[limit] };
      result[key] = { ...saved[key], budget };
    } else if (changed(base[key], feature)) result[key] = feature;
  }
  return result;
}
function rebaseCalendar(
  base: Input["calendar"],
  draft: Input["calendar"],
  saved: Input["calendar"]
): Input["calendar"] {
  if (!base || !draft || !saved) return changed(base, draft) ? draft : saved;
  let result = { ...saved };
  for (const key of ["timeZone", "weekly", "holidays"] as const)
    if (changed(base[key], draft[key])) result = { ...result, [key]: draft[key] };
  return result;
}
