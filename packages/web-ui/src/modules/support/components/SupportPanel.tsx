import { Button } from "@heroui/react";
import { useSupport } from "@m5kdev/frontend/modules/support/hooks/useSupport";
import {
  ArrowLeft,
  ChartNoAxesColumnIncreasing,
  Check,
  Inbox,
  MessageCircle,
  MessagesSquare,
  RotateCcw,
  Settings2,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { type ChatDrafts, useChatDrafts } from "../../../hooks/useChatDrafts";
import { SupportCatalog } from "./SupportCatalog";
import { SupportComposer } from "./SupportComposer";
import { SupportDeskTools } from "./SupportDeskTools";
import { SupportInbox, type SupportState } from "./SupportInbox";
import { SupportMessageList } from "./SupportMessageList";
import { SupportOverview } from "./SupportOverview";
import { SupportSettings } from "./SupportSettings";

export function SupportPanel({
  admin = false,
  source = "web",
}: {
  admin?: boolean;
  source?: string;
}) {
  const state = useSupport(admin, true, { source });
  const drafts = useChatDrafts();
  return <SupportPanelView admin={admin} state={state} drafts={drafts} />;
}

function Transcript({ state, admin }: { state: SupportState; admin: boolean }) {
  const { t } = useTranslation("web-ui");
  const scroll = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const page = state.transcript;

  useLayoutEffect(() => {
    const el = scroll.current;
    if (!el || !page) return;
    if (state.isHistory) el.scrollTop = 0;
    else if (follow.current) el.scrollTop = el.scrollHeight;
  }, [page, state.isHistory]);

  const acknowledged = useRef(new Set<string>());
  const inFlight = useRef(new Set<string>());
  const latestMarkRead = useRef(state.markRead);
  useLayoutEffect(() => {
    latestMarkRead.current = state.markRead;
  }, [state.markRead]);
  useEffect(() => {
    const root = scroll.current;
    if (!root || !page?.case.unreadCount || !window.IntersectionObserver) return;
    const visible = new Set<string>();
    let timer: ReturnType<typeof setTimeout>;
    const flush = () => {
      if (document.visibilityState !== "visible" || !visible.size) return;
      const ids = new Set(
        [...visible].filter((id) => !inFlight.current.has(id) && !acknowledged.current.has(id))
      );
      visible.clear();
      if (!ids.size) return;
      for (const id of ids) inFlight.current.add(id);
      void latestMarkRead.current(ids).then((accepted) => {
        for (const id of ids) {
          inFlight.current.delete(id);
          if (accepted) acknowledged.current.add(id);
        }
      });
    };
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const id = entry.target.getAttribute("data-published-id");
          if (!id || acknowledged.current.has(id)) continue;
          if (entry.isIntersecting) visible.add(id);
          else visible.delete(id);
        }
        clearTimeout(timer);
        timer = setTimeout(flush, 150);
      },
      { root }
    );
    for (const element of root.querySelectorAll("[data-published-id]")) observer.observe(element);
    document.addEventListener("visibilitychange", flush);
    return () => {
      clearTimeout(timer);
      observer.disconnect();
      document.removeEventListener("visibilitychange", flush);
    };
  }, [page]);
  if (!page)
    return (
      <div className="grid flex-1 place-content-center text-sm text-muted" role="status">
        {t(state.error ? "support.failed" : "support.loading")}
      </div>
    );
  return (
    <div
      ref={scroll}
      onScroll={(e) => {
        const el = e.currentTarget;
        follow.current = el.scrollHeight - el.clientHeight - el.scrollTop < 64;
      }}
      className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-5"
    >
      <div className="mx-auto max-w-3xl">
        <div className="mb-2 flex justify-center gap-2">
          {page.hasOlder && (
            <Button size="sm" variant="tertiary" onPress={state.showOlder}>
              {t("support.older")}
            </Button>
          )}
          {state.isHistory && (
            <Button
              size="sm"
              variant="tertiary"
              onPress={() => {
                follow.current = true;
                state.showLatest();
              }}
            >
              {t("support.latest")}
            </Button>
          )}
        </div>
        <SupportMessageList
          messages={page.messages}
          showSource={admin}
          viewerId={state.currentUserId}
          requesterName={
            admin ? state.cases.find((c) => c.id === state.selectedId)?.requesterName : undefined
          }
          onDownload={state.downloadFile}
          onRedact={admin ? state.redactMessage : undefined}
          onTranslate={
            admin && state.settings?.translation.enabled ? state.translateMessage : undefined
          }
          onControl={admin ? state.controlMessage : undefined}
        />
        {page.case.unreadCount > 0 && (
          <div className="mt-3 text-end">
            <Button variant="tertiary" size="sm" onPress={() => state.markRead()}>
              {t("support.markRead")}
            </Button>
          </div>
        )}
        {!admin && page.feedback.eligible && (
          <fieldset className="mx-auto mt-5 w-fit rounded-2xl border border-border bg-surface px-4 py-2 text-center">
            <legend className="px-1 text-xs font-medium">{t("support.csat.question")}</legend>
            <div className="flex gap-1">
              {([-1, 0, 1] as const).map((score, index) => (
                <Button
                  key={score}
                  size="sm"
                  aria-label={t(`support.csat.score.${score}`)}
                  aria-pressed={page.feedback.score === score}
                  variant={page.feedback.score === score ? "secondary" : "tertiary"}
                  className="text-2xl"
                  isDisabled={state.isRating}
                  onPress={() => state.rate(score)}
                >
                  {["🙁", "😐", "🙂"][index]}
                </Button>
              ))}
            </div>
          </fieldset>
        )}
      </div>
    </div>
  );
}

export function SupportPanelView({
  admin = false,
  state,
  drafts,
  onClose,
}: {
  admin?: boolean;
  state: SupportState;
  drafts: ChatDrafts;
  onClose?: () => void;
}) {
  const { t } = useTranslation("web-ui");
  const [section, setSection] = useState<"inbox" | "reports" | "settings">("inbox");
  const [newChat, setNewChat] = useState(() => !!drafts.drafts.new?.reply);
  const [details, setDetails] = useState(false);
  const [openedName, setOpenedName] = useState("");
  const current = state.transcript?.case;
  const item = state.cases.find((c) => c.id === state.selectedId);
  const open = (id: string | null, creating = false) => {
    setSection("inbox");
    if (id !== null && id === state.selectedId) return;
    setNewChat(creating);
    setDetails(false);
    setOpenedName(state.cases.find((c) => c.id === id)?.requesterName ?? "");
    state.selectCase(id);
  };
  const composing =
    !state.selectedId &&
    (newChat || (!admin && !state.cases.length && !state.isLoading && !state.error));
  const reading = !!state.selectedId || composing;
  const inbox = (
    <SupportInbox
      state={state}
      admin={admin}
      onOpen={(id) => open(id)}
      onNew={() => open(null, true)}
    />
  );
  const error = state.error && (
    <div
      role="alert"
      className="flex shrink-0 items-center justify-between gap-2 border-b border-danger/25 bg-danger/10 px-4 py-2 text-xs"
    >
      {t("support.failed")}
      <Button size="sm" variant="tertiary" onPress={() => void state.retry()}>
        {t("support.retry")}
      </Button>
    </div>
  );
  const status = current && (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted">
      <span
        className={`size-1.5 rounded-full ${current.status === "open" ? "bg-accent" : "bg-success"}`}
      />
      {t(`support.status.${current.status}`)}
    </span>
  );
  const title = admin
    ? item?.requesterName || openedName || t("support.chat.thread")
    : current?.subject || t("support.chat.thread");
  const thread = (
    <div className="flex h-full min-h-0 min-w-0 flex-col bg-surface">
      {reading ? (
        <>
          {(state.selectedId || admin || state.cases.length > 0) && (
            <header className="flex shrink-0 items-center gap-2 border-b border-border/70 px-3 py-2">
              <Button
                isIconOnly
                variant="tertiary"
                size="sm"
                className={admin ? "md:hidden" : ""}
                aria-label={t("support.chat.back")}
                onPress={() => open(null)}
              >
                <ArrowLeft size={17} />
              </Button>
              <div className="min-w-0 flex-1">
                <h3 className="truncate text-sm font-semibold">
                  {composing ? t("support.chat.new") : title}
                </h3>
                {current && status}
              </div>
              {current && (
                <>
                  {admin && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onPress={() =>
                        state.updateCase({
                          status: current.status === "resolved" ? "open" : "resolved",
                        })
                      }
                    >
                      {current.status === "resolved" ? (
                        <RotateCcw size={14} />
                      ) : (
                        <Check size={14} />
                      )}{" "}
                      {t(current.status === "resolved" ? "support.reopen" : "support.resolve")}
                    </Button>
                  )}
                  {(admin || state.availability?.calendar) && (
                    <Button
                      isIconOnly
                      size="sm"
                      variant={details ? "secondary" : "tertiary"}
                      aria-expanded={details}
                      aria-label={t("support.chat.details")}
                      onPress={() => setDetails(!details)}
                    >
                      <SlidersHorizontal size={16} />
                    </Button>
                  )}
                </>
              )}
            </header>
          )}
          {details && current && (
            <div className="max-h-[45%] shrink-0 overflow-auto border-b border-border bg-background p-2">
              <SupportDeskTools state={state} admin={admin} />
            </div>
          )}
          {state.selectedId ? (
            <Transcript key={state.selectedId} state={state} admin={admin} />
          ) : (
            <div className="flex min-h-0 flex-1 flex-col items-start justify-end overflow-auto px-5 pb-6 pt-4">
              <span className="mb-3 grid size-11 place-items-center rounded-2xl rounded-es-sm bg-accent/10 text-accent">
                <MessagesSquare size={22} />
              </span>
              <h3 className="text-xl font-semibold tracking-tight">
                {t(admin ? "support.chat.outreach" : "support.chat.greeting")}
              </h3>
              {!admin && (
                <p className="mt-1 text-sm text-muted">
                  {state.availability?.replyExpectation || t("support.chat.greetingHint")}
                </p>
              )}
            </div>
          )}
          {current?.handling === "ai" && (
            <div className="flex shrink-0 items-center justify-between gap-2 border-t border-border px-3 py-1 text-xs text-muted">
              {t("support.author.ai")}
              <Button size="sm" variant="tertiary" onPress={state.requestHuman}>
                {t("support.talkToPerson")}
              </Button>
            </div>
          )}
          {(composing || current) && (
            <SupportComposer
              key={`composer-${state.selectedId ?? "new"}`}
              state={state}
              admin={admin}
              drafts={drafts}
            />
          )}
        </>
      ) : admin ? (
        <div className="m-auto grid justify-items-center gap-3 p-6 text-center">
          <span className="grid size-14 place-items-center rounded-2xl rounded-es-sm bg-accent/10 text-accent">
            <MessagesSquare size={26} />
          </span>
          <h3 className="text-base font-semibold">{t("support.chat.select")}</h3>
          <p className="max-w-xs text-sm text-muted">{t("support.chat.selectHint")}</p>
        </div>
      ) : (
        inbox
      )}
    </div>
  );
  if (!admin)
    return (
      <section
        aria-label={t("support.title")}
        className="flex h-[min(37rem,72dvh)] min-h-0 flex-col overflow-hidden bg-surface"
      >
        <header className="flex shrink-0 items-center gap-3 bg-foreground px-4 py-4 text-background dark:border-b dark:border-accent/30 dark:bg-accent/15 dark:text-foreground">
          <span className="grid size-10 shrink-0 place-items-center rounded-2xl rounded-es-sm bg-background/15 dark:bg-accent/20">
            <MessagesSquare size={22} />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-semibold tracking-tight">{t("support.chat.team")}</h2>
            <p className="truncate text-xs opacity-75">
              {state.availability?.openNow != null
                ? t(state.availability.openNow ? "support.hours.open" : "support.hours.closed")
                : t("support.messages")}
            </p>
          </div>
          {onClose && (
            <Button
              isIconOnly
              size="sm"
              variant="tertiary"
              className="bg-transparent text-inherit hover:bg-background/15 dark:hover:bg-accent/20"
              aria-label={t("support.close")}
              onPress={onClose}
            >
              <X size={18} />
            </Button>
          )}
        </header>
        {error}
        <div className="min-h-0 flex-1">{thread}</div>
      </section>
    );
  return (
    <section
      aria-label={t("support.desk")}
      className="flex h-dvh min-h-0 w-full flex-auto flex-col overflow-hidden bg-surface"
    >
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
        <div className="flex items-center gap-2.5">
          <span className="grid size-9 place-items-center rounded-xl rounded-es-sm bg-foreground text-background">
            <Inbox size={18} />
          </span>
          <h2 className="text-lg font-semibold tracking-tight">{t(`support.chat.${section}`)}</h2>
        </div>
        <div className="flex gap-1">
          {(
            [
              ["inbox", MessageCircle],
              ["reports", ChartNoAxesColumnIncreasing],
              ["settings", Settings2],
            ] as const
          ).map(([value, Icon]) => (
            <Button
              key={value}
              size="sm"
              variant={section === value ? "secondary" : "tertiary"}
              aria-pressed={section === value}
              aria-label={t(`support.chat.${value}`)}
              onPress={() => setSection(value)}
            >
              <Icon size={15} />
              <span className="hidden sm:inline">{t(`support.chat.${value}`)}</span>
            </Button>
          ))}
        </div>
      </header>
      {error}
      {section === "inbox" ? (
        <div className="grid min-h-0 flex-1 md:grid-cols-[minmax(16rem,32%)_minmax(0,1fr)]">
          <div
            className={`min-h-0 flex-col border-e border-border bg-background/60 ${reading ? "hidden md:flex" : "flex"}`}
          >
            {inbox}
          </div>
          <div className={`min-h-0 min-w-0 ${reading ? "block" : "hidden md:block"}`}>{thread}</div>
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto bg-background/50 p-4 sm:p-6">
          <div className="grid gap-4">
            {section === "reports" ? (
              <SupportOverview state={state} onOpen={open} />
            ) : (
              <>
                <SupportSettings state={state} />
                <SupportCatalog state={state} />
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
