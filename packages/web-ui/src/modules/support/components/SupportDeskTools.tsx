import { Button, Form, Input, Label, TextField } from "@heroui/react";
import { useListUsers } from "@m5kdev/frontend/modules/auth/hooks/useAuthAdmin";
import { Check, UserRoundCheck } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { SupportState } from "./SupportInbox";
import { SupportPersonPicker } from "./SupportPersonPicker";

function AssignedPerson({ id }: { id: string }) {
  const people = useListUsers({
    query: { filterField: "id", filterOperator: "eq", filterValue: id, limit: 1 },
  });
  const { t } = useTranslation("web-ui");
  return <>{people.data?.users[0]?.name ?? t("support.chat.assigned")}</>;
}

export function SupportDeskTools({ state, admin }: { state: SupportState; admin: boolean }) {
  const { t, i18n } = useTranslation("web-ui");
  const current = state.transcript?.case;
  if (!current) return null;
  const names = new Intl.DisplayNames([i18n.language], { type: "language" });
  return (
    <div className="grid gap-4 rounded-xl border border-border bg-surface p-3 text-sm">
      {admin && (
        <>
          <dl className="grid gap-1 text-xs">
            <div>
              <dt className="text-muted">{t("support.product")}</dt>
              <dd>{current.guestProduct ?? current.experienceId ?? "default"}</dd>
            </div>
            {current.guestId && (
              <div>
                <dt className="text-muted">{t("support.unverifiedContact")}</dt>
                <dd>{current.requesterName}</dd>
                <dd className="break-all">{current.requesterEmail}</dd>
              </div>
            )}
          </dl>
          <label className="grid gap-1 text-xs font-medium">
            {t("support.language")}
            <select
              className="rounded-lg border border-border bg-surface p-2 text-sm"
              value={current.supportLocale ?? ""}
              onChange={(e) => state.setLanguage(e.target.value || null)}
            >
              <option value="">{t("support.chat.automatic")}</option>
              {(state.availability?.languages ?? []).map((locale) => (
                <option value={locale} key={locale}>
                  {names.of(locale) ?? locale}
                </option>
              ))}
            </select>
          </label>
          <div className="grid gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>
                {t("support.chat.assignee")} ·{" "}
                {current.assignedUserId === state.currentUserId ? (
                  t("support.chat.mine")
                ) : current.assignedUserId ? (
                  <AssignedPerson id={current.assignedUserId} />
                ) : (
                  t("support.unassigned")
                )}
              </span>
              <Button
                size="sm"
                variant="secondary"
                onPress={() =>
                  void state.updateCase({ assignedUserId: state.currentUserId, handling: "human" })
                }
              >
                <UserRoundCheck size={14} />
                {t("support.take")}
              </Button>
            </div>
            <details>
              <summary className="cursor-pointer text-xs text-accent">
                {t("support.chat.reassign")}
              </summary>
              <SupportPersonPicker
                staff
                onChoose={(id) => {
                  if (id) void state.updateCase({ assignedUserId: id, handling: "human" });
                }}
              />
              {current.assignedUserId && (
                <Button
                  size="sm"
                  variant="tertiary"
                  onPress={() => void state.updateCase({ assignedUserId: null, handling: "human" })}
                >
                  {t("support.chat.unassign")}
                </Button>
              )}
            </details>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="grid min-w-0 gap-1 text-xs">
              {t("support.chat.priority")}
              <select
                className="w-full rounded-lg border border-border bg-surface p-2"
                value={current.priority}
                onChange={(e) =>
                  void state.updateCase({
                    priority: e.target.value as "low" | "normal" | "high" | "urgent",
                  })
                }
              >
                {(["low", "normal", "high", "urgent"] as const).map((value) => (
                  <option key={value} value={value}>
                    {t(`support.priority.${value}`)}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid min-w-0 gap-1 text-xs">
              {t("support.chat.waiting")}
              <select
                className="w-full rounded-lg border border-border bg-surface p-2"
                value={current.waitingOn}
                onChange={(e) =>
                  void state.updateCase({
                    waitingOn: e.target.value as "user" | "support" | "external",
                  })
                }
              >
                {(["support", "user", "external"] as const).map((value) => (
                  <option key={value} value={value}>
                    {t(`support.wait.${value}`)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <Form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const until = new FormData(e.currentTarget).get("until");
              void state.updateCase({ snoozedUntil: until ? new Date(String(until)) : null });
            }}
          >
            <TextField name="until" className="min-w-0 flex-1">
              <Label>{t("support.snooze")}</Label>
              <Input type="datetime-local" />
            </TextField>
            <Button size="sm" type="submit">
              {t("support.save")}
            </Button>
          </Form>
          {current.snoozedUntil && (
            <p>{new Date(current.snoozedUntil).toLocaleString(i18n.language)}</p>
          )}
          {!!state.catalog?.tags.length && (
            <div className="flex flex-wrap gap-1">
              {state.catalog.tags.map((tag) => (
                <Button
                  size="sm"
                  key={tag.id}
                  isDisabled={state.savingTags}
                  variant="secondary"
                  aria-pressed={current.tagIds.includes(tag.id)}
                  onPress={() =>
                    state.setTags(
                      current.tagIds.includes(tag.id)
                        ? current.tagIds.filter((id) => id !== tag.id)
                        : [...current.tagIds, tag.id]
                    )
                  }
                >
                  {current.tagIds.includes(tag.id) && <Check size={12} />} {tag.name}
                </Button>
              ))}
            </div>
          )}
          {state.settings?.ai.enabled && current.handling === "human" && (
            <Button
              size="sm"
              variant="secondary"
              onPress={() => void state.updateCase({ handling: "ai" })}
            >
              {t("support.enableAI")}
            </Button>
          )}
        </>
      )}
      {!admin && state.availability?.calendar && (
        <div className="text-xs text-muted">
          {state.availability.calendar.timeZone}
          {state.availability.calendar.weekly.map((w) => (
            <p key={w.day + w.opens}>
              {t(`support.day.${w.day}`)} {w.opens}–{w.closes}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}
