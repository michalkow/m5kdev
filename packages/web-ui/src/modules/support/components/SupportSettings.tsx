import { Button, Checkbox, Form, Input, Label, Skeleton, TextField } from "@heroui/react";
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
  const { t } = useTranslation("web-ui");
  const editor = useSupportSettingsEditor(state.settings, state.saveSettings);
  const settings = editor.accepted;
  if (!settings)
    return state.isSettingsLoading ? (
      <Skeleton className="h-24 w-full rounded-lg" aria-label={t("support.loading")} />
    ) : (
      <p role="status">{t("support.failed")}</p>
    );
  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const feature = (kind: "translation" | "ai") => {
      const enabled = data.get(`${kind}.enabled`) === "true";
      const values = Object.fromEntries(
        limits.map((key) => [key, Number(data.get(`${kind}.${key}`))])
      ) as Record<(typeof limits)[number], number>;
      return { enabled, ...(enabled ? { budget: values } : {}) };
    };
    try {
      await editor.saveGeneral({
        nativeLocales: data.getAll("nativeLocales").map(String),
        fallbackLocale: String(data.get("fallbackLocale") ?? ""),
        translation: feature("translation"),
        ai: feature("ai"),
        inactivityDays: Number(data.get("inactivityDays")),
        csatEnabled: data.get("csatEnabled") === "true",
        replyExpectation: String(data.get("replyExpectation") ?? ""),
      });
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
      <div onChange={() => editor.edit("general")} onInput={() => editor.edit("general")}>
        <Form onSubmit={submit} className="grid gap-3">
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
          <Button type="submit" size="sm" isDisabled={editor.isSaving} isPending={editor.isSaving}>
            {t("support.save")}
          </Button>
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
