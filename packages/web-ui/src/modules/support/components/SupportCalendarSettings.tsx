import { Button, Checkbox, Form, Input, Label, TextArea, TextField } from "@heroui/react";
import type { useSupport } from "@m5kdev/frontend/modules/support/hooks/useSupport";
import { useSupportSettingsEditor } from "@m5kdev/frontend/modules/support/hooks/useSupportSettingsEditor";
import { useState } from "react";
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
  const { t } = useTranslation("web-ui");
  const standaloneEditor = useSupportSettingsEditor(state.settings, state.saveSettings);
  const editor = sharedEditor ?? standaloneEditor;
  const settings = editor.accepted;
  const [windows, setWindows] = useState(
    () =>
      settings?.calendar?.weekly.map((window) => ({ ...window, key: crypto.randomUUID() })) ?? []
  );
  if (!settings) return null;
  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const enabled = data.get("calendarEnabled") === "true";
    try {
      await editor.saveCalendar(
        enabled
          ? {
              timeZone: String(data.get("timeZone") ?? ""),
              weekly: windows.map((_window, index) => ({
                day: Number(data.get(`day.${index}`)),
                opens: String(data.get(`opens.${index}`) ?? ""),
                closes: String(data.get(`closes.${index}`) ?? ""),
              })),
              holidays: String(data.get("holidays") ?? "")
                .split(/\s+/)
                .filter(Boolean),
            }
          : null
      );
    } catch {
      /* Hook displays validation or revision error. */
    }
  };
  return (
    <div onChange={() => editor.edit("calendar")} onInput={() => editor.edit("calendar")}>
      <Form onSubmit={submit} className="mt-3 grid gap-2 rounded-lg border border-border p-3">
        <h4>{t("support.hours.settings")}</h4>
        <Checkbox name="calendarEnabled" value="true" defaultSelected={Boolean(settings.calendar)}>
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
                editor.edit("calendar");
                setWindows((current) => current.filter((item) => item.key !== window.key));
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
            editor.edit("calendar");
            setWindows((current) => [
              ...current,
              { day: 1, opens: "09:00", closes: "17:00", key: crypto.randomUUID() },
            ]);
          }}
        >
          {t("support.hours.add")}
        </Button>
        <TextField name="holidays" defaultValue={settings.calendar?.holidays.join("\n")}>
          <Label>{t("support.hours.holidays")}</Label>
          <TextArea rows={2} />
        </TextField>
        <Button size="sm" type="submit" isDisabled={editor.isSaving} isPending={editor.isSaving}>
          {t("support.save")}
        </Button>
      </Form>
    </div>
  );
}
