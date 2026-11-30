import { Button, Form, Input, Label, TextField } from "@heroui/react";
import type { useSupport } from "@m5kdev/frontend/modules/support/hooks/useSupport";
import { useTranslation } from "react-i18next";
export function SupportOverview({
  state,
  onOpen,
}: {
  state: ReturnType<typeof useSupport>;
  onOpen?: (id: string) => void;
}) {
  const { t, i18n } = useTranslation("web-ui");
  const overview = state.overview;
  if (!overview)
    return <p role="status">{t(state.overviewError ? "support.failed" : "support.loading")}</p>;
  const duration = (ms: number | null) =>
    ms === null
      ? t("support.overview.noSample")
      : `${new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 }).format(ms / 1000)} ${t("support.overview.seconds")}`;
  return (
    <section
      aria-label={t("support.overview.title")}
      className="grid gap-4 rounded-2xl border border-border bg-surface p-4 sm:p-6"
    >
      <h3 className="font-semibold">{t("support.overview.title")}</h3>
      <Form
        className="flex items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void state.setFilters({
            supportSince: String(new FormData(event.currentTarget).get("since") ?? ""),
          });
        }}
      >
        <TextField name="since">
          <Label>{t("support.overview.since")}</Label>
          <Input type="date" defaultValue={state.filters.supportSince} />
        </TextField>
        <Button size="sm" type="submit">
          {t("support.filter.apply")}
        </Button>
      </Form>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {(["open", "unassigned", "support", "user", "external"] as const).map((key) => (
          <div key={key} className="rounded-xl bg-default/65 p-3">
            <dt className="text-xs text-muted">
              {t(
                key === "open" || key === "unassigned"
                  ? `support.overview.${key}`
                  : `support.wait.${key}`
              )}
            </dt>
            <dd className="mt-1 text-2xl font-semibold tabular-nums">
              {key === "open" || key === "unassigned" ? overview[key] : overview.waiting[key]}
            </dd>
          </div>
        ))}
      </dl>
      <p className="text-xs text-muted">
        {t("support.overview.cohort", {
          date: new Intl.DateTimeFormat(i18n.language).format(overview.from),
          count: overview.sampleCases,
        })}
      </p>
      {overview.partial && <p role="status">{t("support.overview.partial")}</p>}
      <p>
        {t("support.overview.firstHuman")}: {t("support.overview.median")}{" "}
        {duration(overview.firstHumanResponse.medianMs)} · p95{" "}
        {duration(overview.firstHumanResponse.p95Ms)} ·{" "}
        {t("support.overview.samples", { count: overview.firstHumanResponse.samples })} ·{" "}
        {t("support.overview.unanswered", { count: overview.firstHumanResponse.unanswered })}
      </p>
      <p>
        {t("support.overview.handoff")}: {t("support.overview.median")}{" "}
        {duration(overview.handoffWait.medianMs)} · p95 {duration(overview.handoffWait.p95Ms)}
      </p>
      {(["human", "ai"] as const).map((kind) => (
        <p key={kind}>
          {t(`support.overview.csat.${kind}`)}:{" "}
          {overview.csat[kind].positive === null
            ? t("support.overview.noSample")
            : new Intl.NumberFormat(i18n.language, {
                style: "percent",
                maximumFractionDigits: 1,
              }).format(overview.csat[kind].positive)}{" "}
          · {t("support.overview.samples", { count: overview.csat[kind].samples })}
        </p>
      ))}
      <h4 className="text-sm font-medium">{t("support.overview.oldest")}</h4>
      <div className="grid gap-1">
        {overview.oldestUnanswered.map((item) => (
          <Button
            key={item.id}
            size="sm"
            variant="tertiary"
            className="justify-start"
            onPress={() => (onOpen ?? state.selectCase)(item.id)}
          >
            {item.subject || t("support.chat.thread")} ·{" "}
            {new Intl.DateTimeFormat(i18n.language, {
              dateStyle: "short",
              timeStyle: "short",
            }).format(item.since)}
          </Button>
        ))}
      </div>
    </section>
  );
}
