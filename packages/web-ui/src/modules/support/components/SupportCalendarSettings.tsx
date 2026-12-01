import { Button, Checkbox, Form, Input, Label, TextArea, TextField } from "@heroui/react";
import type { useSupport } from "@m5kdev/frontend/modules/support/hooks/useSupport";
import { useSupportSettingsEditor } from "@m5kdev/frontend/modules/support/hooks/useSupportSettingsEditor";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { SimpleSelect } from "../../../components/ui/SimpleSelect";

type State = ReturnType<typeof useSupport>;
export function SupportCalendarSettings({
  state,
  editor: sharedEditor,
}: {
  state: State;
  editor?: ReturnType<typeof useSupportSettingsEditor>;
}) {
  if (sharedEditor) return <SupportCalendarForm editor={sharedEditor} />;
  return <StandaloneSupportCalendar state={state} />;
}
function StandaloneSupportCalendar({ state }: { state: State }) {
  const [reset, setReset] = useState<{
    generation: number;
    snapshot?: NonNullable<State["settings"]>;
    draft?: NonNullable<State["settings"]>;
  }>({ generation: 0 });
  return (
    <StandaloneCalendarEditor
      key={reset.generation}
      state={state}
      snapshot={reset.snapshot}
      draft={reset.draft}
      onReset={(snapshot, draft) =>
        setReset((previous) => ({ generation: previous.generation + 1, snapshot, draft }))
      }
    />
  );
}
function StandaloneCalendarEditor({
  state,
  snapshot,
  draft,
  onReset,
}: {
  state: State;
  snapshot?: NonNullable<State["settings"]>;
  draft?: NonNullable<State["settings"]>;
  onReset: (
    snapshot: NonNullable<State["settings"]>,
    draft?: NonNullable<State["settings"]>
  ) => void;
}) {
  const { t } = useTranslation("web-ui");
  const editor = useSupportSettingsEditor(
    snapshot
      ? { ...snapshot, workingLocale: state.settings?.workingLocale ?? snapshot.workingLocale }
      : state.settings,
    state.saveSettings,
    state.refreshSettings,
    draft
  );
  return (
    <section>
      <SupportCalendarForm editor={editor} />
      {editor.error && <p role="alert">{editor.error}</p>}
      {editor.reconciliation === "conflict" && (
        <>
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
        </>
      )}
      {editor.reconciliation === "review" && (
        <>
          <p>{t("support.settings.review")}</p>
          <dl>
            <dt>{t("support.hours.timeZone")}</dt>
            <dd>{editor.accepted?.calendar?.timeZone}</dd>
            <dt>{t("support.hours.settings")}</dt>
            <dd>
              {editor.accepted?.calendar?.weekly
                .map(
                  (window) => `${t(`support.day.${window.day}`)} ${window.opens}–${window.closes}`
                )
                .join(", ")}
            </dd>
            <dt>{t("support.hours.holidays")}</dt>
            <dd>{editor.accepted?.calendar?.holidays.join(", ")}</dd>
          </dl>
          <Button
            onPress={() => {
              if (editor.accepted) onReset(editor.accepted, editor.getDraftSettings());
            }}
          >
            {t("support.settings.keepEdits")}
          </Button>
          <Button
            onPress={() => {
              if (editor.accepted) onReset(editor.accepted);
            }}
          >
            {t("support.settings.discardEdits")}
          </Button>
        </>
      )}
    </section>
  );
}
function SupportCalendarForm({ editor }: { editor: ReturnType<typeof useSupportSettingsEditor> }) {
  const { t } = useTranslation("web-ui");
  const settings = editor.draftSettings;
  const [windows, setWindows] = useState(
    () =>
      settings?.calendar?.weekly.map((window) => ({ ...window, key: crypto.randomUUID() })) ?? []
  );
  const windowRows = useRef(windows);
  if (!settings) return null;
  const readCalendar = (data: FormData) =>
    data.get("calendarEnabled") === "true"
      ? {
          timeZone: String(data.get("timeZone") ?? ""),
          weekly: windowRows.current.map((window, index) => ({
            day: window.day,
            opens: String(data.get(`opens.${index}`) ?? ""),
            closes: String(data.get(`closes.${index}`) ?? ""),
          })),
          holidays: String(data.get("holidays") ?? "")
            .split(/\s+/)
            .filter(Boolean),
        }
      : null;
  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    await editor.saveCalendar(readCalendar(new FormData(event.currentTarget)));
  };
  return (
    <div
      onInput={(event) => {
        const form = event.currentTarget.querySelector("form");
        if (form) editor.editCalendar(readCalendar(new FormData(form)));
      }}
      onChange={(event) => {
        const form = event.currentTarget.querySelector("form");
        if (form) editor.editCalendar(readCalendar(new FormData(form)));
      }}
    >
      <Form onSubmit={submit} className="mt-3 grid gap-2 rounded-lg border border-border p-3">
        <fieldset disabled={editor.reconciliation !== "editing"} className="contents">
          <h4>{t("support.hours.settings")}</h4>
          <Checkbox
            name="calendarEnabled"
            value="true"
            defaultSelected={Boolean(settings.calendar)}
          >
            <Checkbox.Content>
              <Checkbox.Control>
                <Checkbox.Indicator />
              </Checkbox.Control>
              {t("support.hours.enable")}
            </Checkbox.Content>
          </Checkbox>
          <TextField
            name="timeZone"
            defaultValue={
              settings.calendar?.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone
            }
          >
            <Label>{t("support.hours.timeZone")}</Label>
            <Input />
          </TextField>
          {windows.map((window, index) => (
            <div key={window.key} className="grid gap-2 sm:grid-cols-4">
              <SimpleSelect
                name={`day.${index}`}
                label={t("support.hours.day")}
                defaultSelectedKey={String(window.day)}
                isDisabled={editor.reconciliation !== "editing"}
                onSelectionChange={(key) => {
                  if (editor.reconciliation !== "editing") return;
                  const day = Number(key);
                  const next = windowRows.current.map((item) =>
                    item.key === window.key ? { ...item, day } : item
                  );
                  windowRows.current = next;
                  setWindows(next);
                  const draft = editor.getDraftSettings()?.calendar;
                  if (draft)
                    editor.editCalendar({
                      ...draft,
                      weekly: draft.weekly.map((item, row) =>
                        row === index ? { ...item, day } : item
                      ),
                    });
                }}
                data={Array.from({ length: 7 }, (_, day) => ({
                  value: String(day),
                  label: t(`support.day.${day}`),
                }))}
              />
              <TextField name={`opens.${index}`} type="time" defaultValue={window.opens}>
                <Label>{t("support.hours.opens")}</Label>
                <Input />
              </TextField>
              <TextField name={`closes.${index}`} type="time" defaultValue={window.closes}>
                <Label>{t("support.hours.closes")}</Label>
                <Input />
              </TextField>
              <Button
                size="sm"
                variant="tertiary"
                onPress={() => {
                  if (editor.reconciliation !== "editing") return;
                  const currentCalendar = editor.getDraftSettings()?.calendar;
                  if (currentCalendar)
                    editor.editCalendar({
                      ...currentCalendar,
                      weekly: currentCalendar.weekly.filter(
                        (_item, currentIndex) => currentIndex !== index
                      ),
                    });
                  windowRows.current = windowRows.current.filter((item) => item.key !== window.key);
                  setWindows(windowRows.current);
                }}
              >
                {t("support.hours.remove")}
              </Button>
            </div>
          ))}
          <Button
            size="sm"
            variant="tertiary"
            onPress={() => {
              if (editor.reconciliation !== "editing") return;
              const currentCalendar = editor.getDraftSettings()?.calendar;
              if (currentCalendar)
                editor.editCalendar({
                  ...currentCalendar,
                  weekly: [...currentCalendar.weekly, { day: 1, opens: "09:00", closes: "17:00" }],
                });
              windowRows.current = [
                ...windowRows.current,
                { day: 1, opens: "09:00", closes: "17:00", key: crypto.randomUUID() },
              ];
              setWindows(windowRows.current);
            }}
          >
            {t("support.hours.add")}
          </Button>
          <TextField name="holidays" defaultValue={settings.calendar?.holidays.join("\n")}>
            <Label>{t("support.hours.holidays")}</Label>
            <TextArea rows={2} />
          </TextField>
          <Button
            size="sm"
            type="submit"
            isDisabled={editor.isSaving || editor.reconciliation !== "editing"}
            isPending={editor.isSaving}
          >
            {t("support.save")}
          </Button>
        </fieldset>
      </Form>
    </div>
  );
}
