import { Button, Input, TextField } from "@heroui/react";
import type { useSupport } from "@m5kdev/frontend/modules/support/hooks/useSupport";
import {
  CheckCheck,
  ChevronRight,
  Inbox,
  ListFilter,
  MessageCircle,
  Search,
  SquarePen,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { SupportPersonPicker } from "./SupportPersonPicker";

export type SupportState = ReturnType<typeof useSupport>;

export function SupportInbox({
  state,
  admin,
  onOpen,
  onNew,
}: {
  state: SupportState;
  admin: boolean;
  onOpen: (id: string) => void;
  onNew: () => void;
}) {
  const { t, i18n } = useTranslation("web-ui");
  const { filters } = state;
  const queue =
    filters.status === "resolved" ? "resolved" : filters.supportView === "all" ? "all" : "open";
  const time = new Intl.DateTimeFormat(i18n.language, { month: "short", day: "numeric" });
  return (
    <nav aria-label={t("support.requests")} className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="flex items-center justify-between gap-2 px-4 py-3">
        <h3 className="text-sm font-semibold">
          {t(admin ? "support.requests" : "support.chat.history")}
        </h3>
        <Button size="sm" variant="secondary" onPress={onNew}>
          <SquarePen size={15} />
          {t("support.chat.new")}
        </Button>
      </div>
      {admin && (
        <div className="space-y-3 px-4 pb-3">
          <div className="flex gap-1 rounded-xl bg-default/65 p-1">
            {(["open", "resolved", "all"] as const).map((key) => (
              <Button
                key={key}
                size="sm"
                variant="tertiary"
                className={`h-8 min-w-0 flex-1 rounded-lg text-xs ${queue === key ? "bg-surface font-semibold shadow-sm" : ""}`}
                aria-pressed={queue === key}
                onPress={() =>
                  void state.setFilters({
                    status: key === "all" ? "" : key,
                    supportView: key === "open" ? "active" : "all",
                  })
                }
              >
                {t(key === "all" ? "support.chat.all" : `support.status.${key}`)}
              </Button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <TextField
              className="relative min-w-0 flex-1"
              aria-label={t("support.chat.search")}
              value={filters.q}
              onChange={(q) => void state.setFilters({ q })}
            >
              <Search
                size={15}
                className="pointer-events-none absolute start-3 top-1/2 z-10 -translate-y-1/2 text-muted"
              />
              <Input
                type="search"
                maxLength={200}
                placeholder={t("support.chat.search")}
                className="w-full ps-9 text-sm"
              />
            </TextField>
          </div>
          <TextField
            aria-label={t("support.product")}
            value={filters.supportProduct}
            onChange={(value) => void state.setFilters({ supportProduct: value })}
          >
            <Input placeholder={t("support.product")} maxLength={100} />
          </TextField>
          <details className="text-xs">
            <summary className="flex w-fit cursor-pointer items-center gap-1.5 rounded text-muted hover:text-foreground">
              <ListFilter size={14} />
              {t("support.chat.filters")}
              {[filters.priority, filters.waitingOn, filters.assignee].filter(Boolean).length >
                0 && (
                <span className="rounded-full bg-accent/15 px-1.5 text-accent">
                  {[filters.priority, filters.waitingOn, filters.assignee].filter(Boolean).length}
                </span>
              )}
            </summary>
            <div className="mt-2 grid gap-2">
              {(
                [
                  [
                    "priority",
                    "support.chat.priority",
                    ["low", "normal", "high", "urgent"],
                    "support.priority.",
                  ],
                  [
                    "waitingOn",
                    "support.chat.waiting",
                    ["support", "user", "external"],
                    "support.wait.",
                  ],
                  ["assignee", "support.chat.assignee", ["mine", "unassigned"], "support.chat."],
                ] as const
              ).map(([field, label, choices, prefix]) => (
                <label key={field} className="flex items-center justify-between gap-2">
                  {t(label)}
                  <select
                    className="max-w-[65%] rounded-md border border-border bg-surface p-1.5"
                    value={filters[field]}
                    onChange={(e) => void state.setFilters({ [field]: e.target.value })}
                  >
                    {field === "assignee" &&
                      filters.assignee &&
                      filters.assignee !== state.currentUserId &&
                      filters.assignee !== "unassigned" && (
                        <option value={filters.assignee}>{t("support.chat.assigned")}</option>
                      )}
                    <option value="">{t("support.chat.any")}</option>
                    {choices.map((choice) => (
                      <option key={choice} value={choice === "mine" ? state.currentUserId : choice}>
                        {t(prefix + choice)}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
              <details>
                <summary className="cursor-pointer text-accent">
                  {t("support.chat.findStaff")}
                </summary>
                <SupportPersonPicker
                  key={filters.assignee}
                  staff
                  onChoose={(id) => {
                    if (id) void state.setFilters({ assignee: id });
                  }}
                />
              </details>
            </div>
          </details>
        </div>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto border-t border-border/70">
        {state.cases.map((item) => {
          const name = admin
            ? item.requesterName
            : item.subject || item.preview || t("support.chat.thread");
          const selected = state.selectedId === item.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-current={selected ? "true" : undefined}
              onClick={() => onOpen(item.id)}
              className={`group flex w-full items-start gap-3 border-b border-border/60 border-s-[3px] px-3 py-3.5 text-start outline-offset-[-3px] hover:bg-default/60 ${selected ? "border-s-accent bg-accent/5" : "border-s-transparent"}`}
            >
              <span
                aria-hidden="true"
                className={`grid size-9 shrink-0 place-items-center rounded-xl ${admin ? "bg-accent/10 text-accent" : "bg-default text-muted"}`}
              >
                {admin ? (
                  name
                    .trim()
                    .split(/\s+/u)
                    .slice(0, 2)
                    .map((part) => Array.from(part)[0])
                    .join("")
                    .toLocaleUpperCase(i18n.language)
                ) : (
                  <MessageCircle size={17} />
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold">{name}</span>
                  <time className="shrink-0 text-[11px] text-muted">
                    {new Date(item.updatedAt).toDateString() === new Date().toDateString()
                      ? new Date(item.updatedAt).toLocaleTimeString(i18n.language, {
                          hour: "numeric",
                          minute: "2-digit",
                        })
                      : time.format(new Date(item.updatedAt))}
                  </time>
                </span>
                {admin && (
                  <span className="mt-1 block text-[11px] text-muted">
                    {item.guestProduct ?? item.experienceId ?? "default"}
                    {item.guestId && (
                      <>
                        {" "}
                        · {t("support.unverifiedContact")} · {item.requesterEmail}
                      </>
                    )}
                  </span>
                )}
                <span className="mt-1 flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate text-xs text-muted">
                    {admin
                      ? item.subject || item.preview || t("support.chat.thread")
                      : (item.subject && item.preview) || t(`support.status.${item.status}`)}
                  </span>
                  {item.unreadCount > 0 ? (
                    <span className="rounded-full bg-accent px-1.5 text-xs font-semibold text-accent-foreground">
                      {item.unreadCount}
                    </span>
                  ) : item.status === "resolved" ? (
                    <CheckCheck size={15} aria-label={t("support.status.resolved")} />
                  ) : (
                    <ChevronRight size={14} aria-hidden className="text-muted" />
                  )}
                </span>
                {admin &&
                  (item.priority === "urgent" ||
                    item.priority === "high" ||
                    (item.snoozedUntil && new Date(item.snoozedUntil) > new Date())) && (
                    <span className="mt-1.5 flex gap-1 text-[11px] font-medium">
                      {(item.priority === "urgent" || item.priority === "high") && (
                        <span className="rounded bg-warning/15 px-1.5">
                          {t(`support.priority.${item.priority}`)}
                        </span>
                      )}
                      {item.snoozedUntil && new Date(item.snoozedUntil) > new Date() && (
                        <span className="rounded bg-default px-1.5">
                          {t("support.chat.snoozed")}
                        </span>
                      )}
                    </span>
                  )}
              </span>
            </button>
          );
        })}
        {!state.cases.length && (
          <div className="flex flex-col items-center gap-2 p-6 text-center text-sm text-muted">
            <Inbox size={22} />
            {t(state.isLoading ? "support.loading" : "support.chat.noMatches")}
          </div>
        )}
        {state.hasMoreCases && (
          <Button variant="tertiary" size="sm" className="m-2" onPress={state.loadMoreCases}>
            {t("support.moreCases")}
          </Button>
        )}
      </div>
    </nav>
  );
}
