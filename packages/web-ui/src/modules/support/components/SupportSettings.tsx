import { Button, Checkbox, Form, Input, Label, Skeleton, TextArea, TextField } from "@heroui/react";
import {
  supportBudgetSchema,
  supportInactivityDaysSchema,
} from "@m5kdev/commons/modules/support/support.schema";
import type { useSupport } from "@m5kdev/frontend/modules/support/hooks/useSupport";
import { useSupportSettingsEditor } from "@m5kdev/frontend/modules/support/hooks/useSupportSettingsEditor";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { SupportCalendarSettings } from "./SupportCalendarSettings";

type State = ReturnType<typeof useSupport>;
const limits = [
  "monthlyCalls",
  "dailyUserCalls",
  "maxInputCharacters",
  "maxOutputCharacters",
  "concurrency",
  "attempts",
  "timeoutMs",
] as const;
export function SupportSettings({ state }: { state: State }) {
  const [reset, setReset] = useState<{
    generation: number;
    snapshot?: NonNullable<State["settings"]>;
    draft?: NonNullable<State["settings"]>;
  }>({ generation: 0 });
  return (
    <SupportSettingsForm
      key={reset.generation}
      state={state}
      initialSettings={reset.snapshot}
      initialDraft={reset.draft}
      onDiscard={(snapshot, draft) =>
        setReset((current) => ({ generation: current.generation + 1, snapshot, draft }))
      }
    />
  );
}

function SupportSettingsForm({
  state,
  initialSettings,
  initialDraft,
  onDiscard,
}: {
  state: State;
  initialSettings?: NonNullable<State["settings"]>;
  initialDraft?: NonNullable<State["settings"]>;
  onDiscard: (
    snapshot: NonNullable<State["settings"]>,
    draft?: NonNullable<State["settings"]>
  ) => void;
}) {
  const { t } = useTranslation("web-ui");
  const editor = useSupportSettingsEditor(
    initialSettings
      ? {
          ...initialSettings,
          workingLocale: state.settings?.workingLocale ?? initialSettings.workingLocale,
        }
      : state.settings,
    state.saveSettings,
    state.refreshSettings,
    initialDraft
  );
  const settings = editor.draftSettings;
  if (!settings)
    return state.isSettingsLoading ? (
      <Skeleton className="h-24 w-full rounded-lg" aria-label={t("support.loading")} />
    ) : (
      <p role="status">{t("support.failed")}</p>
    );
  const readGeneral = (data: FormData) => {
    const feature = (kind: "translation" | "ai") => {
      const enabled = data.get(`${kind}.enabled`) === "true";
      const values = Object.fromEntries(
        limits.map((key) => [key, Number(data.get(`${kind}.${key}`))])
      ) as Record<(typeof limits)[number], number>;
      return { enabled, ...(enabled ? { budget: values } : {}) };
    };
    return {
      nativeLocales: data.getAll("nativeLocales").map(String),
      fallbackLocale: String(data.get("fallbackLocale") ?? ""),
      translation: feature("translation"),
      ai: feature("ai"),
      inactivityDays: Number(data.get("inactivityDays")),
      csatEnabled: data.get("csatEnabled") === "true",
      replyExpectation: String(data.get("replyExpectation") ?? ""),
      aiHandoffMessages: Object.fromEntries(
        settings.locales
          .map((locale) => [locale, String(data.get(`aiHandoffMessages.${locale}`) ?? "").trim()])
          .filter(([, body]) => body)
      ),
    };
  };
  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);

    try {
      await editor.saveGeneral(readGeneral(data));
    } catch {
      /* The query hook exposes the mutation error. */
    }
  };
  return (
    <section className="rounded-2xl border border-border bg-surface p-4">
      <h3 className="font-semibold">{t("support.settings.title")}</h3>
      <p className="my-2 text-xs text-muted">
        {t("support.settings.appLocales", { locales: settings.locales.join(", ") })}
      </p>
      <div
        onInput={(event) => {
          const form = event.currentTarget.querySelector("form");
          if (form) editor.editGeneral(readGeneral(new FormData(form)));
        }}
        onChange={(event) => {
          const form = event.currentTarget.querySelector("form");
          if (form) editor.editGeneral(readGeneral(new FormData(form)));
        }}
      >
        <Form onSubmit={submit} className="grid gap-3">
          <fieldset disabled={editor.reconciliation !== "editing"} className="contents">
            <fieldset>
              <legend className="mb-2 text-sm font-medium">{t("support.settings.native")}</legend>
              <div className="flex flex-wrap gap-2">
                {settings.locales.map((locale) => (
                  <label
                    key={locale}
                    className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm"
                  >
                    <input
                      type="checkbox"
                      name="nativeLocales"
                      value={locale}
                      defaultChecked={settings.nativeLocales.includes(locale)}
                    />
                    {locale}
                  </label>
                ))}
              </div>
            </fieldset>
            <label className="grid gap-1 text-sm font-medium">
              {t("support.settings.fallback")}
              <select
                className="rounded-lg border border-border bg-surface p-2"
                name="fallbackLocale"
                defaultValue={settings.fallbackLocale}
              >
                {settings.locales.map((locale) => (
                  <option key={locale}>{locale}</option>
                ))}
              </select>
            </label>
            <TextField
              name="inactivityDays"
              defaultValue={String(settings.inactivityDays)}
              isRequired
            >
              <Label>{t("support.settings.inactivityDays")}</Label>
              <Input
                type="number"
                min={supportInactivityDaysSchema.minValue ?? undefined}
                max={supportInactivityDaysSchema.maxValue ?? undefined}
                step={1}
              />
            </TextField>
            <TextField
              name="replyExpectation"
              defaultValue={settings.replyExpectation}
              maxLength={500}
            >
              <Label>{t("support.settings.expectation")}</Label>
              <Input />
            </TextField>
            <fieldset className="grid gap-3">
              <legend className="text-sm font-medium">
                {t("support.settings.aiHandoffMessages")}
              </legend>
              <p className="text-xs text-muted">{t("support.settings.aiHandoffHelp")}</p>
              {settings.locales.map((locale) => (
                <TextField
                  key={locale}
                  name={`aiHandoffMessages.${locale}`}
                  defaultValue={settings.aiHandoffMessages[locale] ?? ""}
                  maxLength={2000}
                >
                  <Label>{t("support.settings.aiHandoffLocale", { locale })}</Label>
                  <TextArea rows={3} />
                </TextField>
              ))}
            </fieldset>
            <Checkbox name="csatEnabled" value="true" defaultSelected={settings.csatEnabled}>
              <Checkbox.Content>
                <Checkbox.Control>
                  <Checkbox.Indicator />
                </Checkbox.Control>
                {t("support.csat.enable")}
              </Checkbox.Content>
            </Checkbox>
            {(["translation", "ai"] as const).map((kind) => (
              <SupportFeatureSettings key={kind} kind={kind} settings={settings[kind]} />
            ))}
            <Button
              type="submit"
              size="sm"
              isDisabled={editor.isSaving || editor.reconciliation !== "editing"}
              isPending={editor.isSaving}
            >
              {t("support.save")}
            </Button>
          </fieldset>
        </Form>
      </div>
      <Form
        className="mt-3 flex items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          state.setWorkingLocale({
            locale: String(new FormData(event.currentTarget).get("locale") ?? ""),
          });
        }}
      >
        <label className="grid gap-1 text-sm font-medium">
          {t("support.settings.working")}
          <select
            className="rounded-lg border border-border bg-surface p-2"
            name="locale"
            defaultValue={settings.workingLocale}
          >
            {settings.locales.map((locale) => (
              <option key={locale}>{locale}</option>
            ))}
          </select>
        </label>
        <Button type="submit" size="sm">
          {t("support.save")}
        </Button>
      </Form>
      {editor.error && <p role="alert">{editor.error}</p>}
      {editor.reconciliation === "conflict" && (
        <section className="my-3 grid gap-2" role="status">
          <p>{t("support.settings.conflict")}</p>
          <Button
            isDisabled={editor.isSaving}
            isPending={editor.isSaving}
            onPress={() => {
              void editor.refresh();
            }}
          >
            {t("support.settings.loadCurrent")}
          </Button>
        </section>
      )}
      {editor.reconciliation === "review" && (
        <section className="my-3 grid gap-2">
          <p>{t("support.settings.review")}</p>
          <SupportSavedSettings settings={editor.accepted ?? settings} />
          <div className="flex gap-2">
            <Button
              onPress={() => {
                if (editor.accepted) onDiscard(editor.accepted, editor.getDraftSettings());
              }}
            >
              {t("support.settings.keepEdits")}
            </Button>
            <Button
              onPress={() => {
                if (editor.accepted) onDiscard(editor.accepted);
              }}
            >
              {t("support.settings.discardEdits")}
            </Button>
          </div>
        </section>
      )}
      <SupportCalendarSettings state={state} editor={editor} />
      <section className="mt-3 grid gap-2" aria-label={t("support.documentation.title")}>
        <TextField name="manifest">
          <Label>{t("support.documentation.upload")}</Label>
          <Input
            type="file"
            accept="application/json,.json"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void state.stageDocumentation(file);
            }}
          />
        </TextField>
        {state.isDocumentationLoading && (
          <Skeleton className="h-12 w-full rounded-lg" aria-label={t("support.loading")} />
        )}
        {state.documentationError && <p role="status">{t("support.failed")}</p>}
        {state.documentation?.map((corpus) => (
          <div key={corpus.id} className="flex items-center justify-between gap-2 text-xs">
            <span>
              {corpus.version.slice(0, 12)} · {t(`support.documentation.state.${corpus.state}`)}{" "}
              {corpus.error && t("support.documentation.failed")}
            </span>
            <Button
              size="sm"
              variant="tertiary"
              onPress={() => state.withdrawDocumentation({ version: corpus.version })}
            >
              {t("support.documentation.withdraw")}
            </Button>
          </div>
        ))}
      </section>
    </section>
  );
}

function SupportFeatureSettings({
  kind,
  settings,
}: {
  kind: "translation" | "ai";
  settings: NonNullable<State["settings"]>["translation"];
}) {
  const { t } = useTranslation("web-ui");
  const [enabled, setEnabled] = useState(settings.enabled);
  return (
    <fieldset className="grid gap-2 rounded-lg border border-border p-3">
      <legend>{t(`support.settings.${kind}`)}</legend>
      <Checkbox name={`${kind}.enabled`} value="true" isSelected={enabled} onChange={setEnabled}>
        <Checkbox.Content>
          <Checkbox.Control>
            <Checkbox.Indicator />
          </Checkbox.Control>
          {t("support.settings.enable")}
        </Checkbox.Content>
      </Checkbox>
      <details open={enabled || undefined}>
        <summary className="cursor-pointer text-xs font-medium">{t("support.chat.usage")}</summary>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {limits.map((key) => (
            <TextField
              key={key}
              name={`${kind}.${key}`}
              defaultValue={settings.budget ? String(settings.budget[key]) : ""}
              isRequired={enabled}
              isDisabled={!enabled}
              type="number"
            >
              <Label>{t(`support.settings.${key}`)}</Label>
              <Input
                min={supportBudgetSchema.shape[key].minValue ?? undefined}
                max={supportBudgetSchema.shape[key].maxValue ?? undefined}
                step={1}
              />
            </TextField>
          ))}
        </div>
      </details>
    </fieldset>
  );
}

function SupportSavedSettings({ settings }: { settings: NonNullable<State["settings"]> }) {
  const { t } = useTranslation("web-ui");
  const enabled = (value: boolean) =>
    t(value ? "support.settings.enabled" : "support.settings.disabled");
  const rows = [
    [t("support.settings.native"), settings.nativeLocales.join(", ")],
    [t("support.settings.fallback"), settings.fallbackLocale],
    [t("support.settings.inactivityDays"), settings.inactivityDays],
    [t("support.settings.expectation"), settings.replyExpectation],
    ...settings.locales.map((locale) => [
      t("support.settings.aiHandoffLocale", { locale }),
      settings.aiHandoffMessages[locale] ?? t("support.settings.aiHandoffDefault"),
    ]),
    [t("support.csat.enable"), enabled(settings.csatEnabled)],
    ...(["translation", "ai"] as const).flatMap((kind) => [
      [t(`support.settings.${kind}`), enabled(settings[kind].enabled)],
      ...(settings[kind].budget
        ? limits.map((key) => [
            `${t(`support.settings.${kind}`)} · ${t(`support.settings.${key}`)}`,
            settings[kind].budget?.[key],
          ])
        : []),
    ]),
    [t("support.hours.enable"), enabled(Boolean(settings.calendar))],
    ...(settings.calendar
      ? [
          [t("support.hours.timeZone"), settings.calendar.timeZone],
          [
            t("support.hours.settings"),
            settings.calendar.weekly
              .map((window) => `${t(`support.day.${window.day}`)} ${window.opens}–${window.closes}`)
              .join(", "),
          ],
          [t("support.hours.holidays"), settings.calendar.holidays.join(", ")],
        ]
      : []),
  ];
  return (
    <details open>
      <summary>{t("support.settings.currentSaved")}</summary>
      <dl className="grid gap-2 text-sm sm:grid-cols-2">
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt className="font-medium">{label}</dt>
            <dd className="whitespace-pre-wrap break-words">{value}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}
