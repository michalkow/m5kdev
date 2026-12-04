import { Button, Form, Input, Label, TextField } from "@heroui/react";
import type { SupportAppRouter } from "@m5kdev/backend/modules/support/support.trpc";
import type { inferRouterOutputs } from "@trpc/server";
import { LockKeyhole, Paperclip } from "lucide-react";
import { useTranslation } from "react-i18next";
import { SupportMessageBody } from "./SupportMessageBody";

type Transcript = inferRouterOutputs<SupportAppRouter>["support"]["getCase"];
export function SupportMessageList({
  messages,
  viewerId,
  requesterName,
  showSource = false,
  onDownload,
  onRedact,
  onTranslate,
  onControl,
}: {
  viewerId?: string;
  requesterName?: string;
  messages: Transcript["messages"];
  showSource?: boolean;
  onDownload?: (id: string) => Promise<void>;
  onTranslate?: (id: string) => void;
  onControl?: (id: string, action: "retry" | "send-original" | "publish-preview") => void;
  onRedact?: (id: string, reason: string) => Promise<void>;
}) {
  const { t, i18n } = useTranslation("web-ui");
  const time = new Intl.DateTimeFormat(i18n.language, { hour: "numeric", minute: "2-digit" });
  return (
    <div
      role="log"
      aria-label={t("support.messages")}
      aria-live="polite"
      className="flex flex-col gap-4"
    >
      {messages.map((message, index) => {
        const own = showSource ? message.authorKind === "admin" : message.authorKind === "user";
        const note = message.visibility === "internal";
        const stamp = new Date(message.publishedAt ?? message.acceptedAt);
        const previous = messages[index - 1];
        const newDay =
          !previous ||
          new Date(previous.publishedAt ?? previous.acceptedAt).toDateString() !==
            stamp.toDateString();
        return (
          <div key={message.id} className="flex flex-col">
            {newDay && (
              <p className="mb-4 text-center text-[11px] font-medium text-muted">
                {stamp.toLocaleDateString(i18n.language, {
                  weekday: "short",
                  month: "short",
                  day: "numeric",
                })}
              </p>
            )}
            <article
              data-published-id={message.publishedAt ? message.id : undefined}
              className={`max-w-[88%] min-w-0 ${own ? "self-end" : "self-start"}`}
            >
              <p
                className={`mb-1 flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-muted ${own ? "justify-end" : ""}`}
              >
                {viewerId && viewerId === message.authorUserId
                  ? t("support.chat.you")
                  : message.authorKind === "user" && requesterName
                    ? requesterName
                    : t(`support.author.${message.authorKind}`)}{" "}
                {note && (
                  <span className="inline-flex items-center gap-1">
                    <LockKeyhole size={11} />
                    {t("support.chat.note")}
                  </span>
                )}
                <time dateTime={stamp.toISOString()}>{time.format(stamp)}</time>
                {showSource && (
                  <span className="ms-2 break-all">
                    {t("support.source", { source: message.source })}
                  </span>
                )}
              </p>
              <div
                className={`rounded-2xl px-3.5 py-2.5 text-sm ${note ? "rounded-ee-sm bg-warning/15 text-foreground" : own ? "rounded-ee-sm bg-accent text-accent-foreground" : "rounded-es-sm bg-default text-foreground"}`}
              >
                {message.redactedAt ? (
                  <p>{t("support.redacted")}</p>
                ) : (
                  <SupportMessageBody>{message.publishedBody ?? message.body}</SupportMessageBody>
                )}
                {!message.redactedAt &&
                  message.publishedBody &&
                  message.publishedBody !== message.body && (
                    <details className="text-sm">
                      <summary>{t("support.original")}</summary>
                      <SupportMessageBody>{message.body}</SupportMessageBody>
                    </details>
                  )}
                {!message.redactedAt &&
                  message.renditions?.map((rendition) => (
                    <details key={rendition.locale} className="text-sm">
                      <summary>
                        {rendition.locale} · {rendition.provider}
                      </summary>
                      <SupportMessageBody>{rendition.text}</SupportMessageBody>
                    </details>
                  ))}
                {onControl && !message.publishedAt && !message.redactedAt && (
                  <div className="flex flex-wrap gap-2">
                    <span className="text-xs">
                      {t(`support.translation.${message.translationState}`)}
                    </span>
                    {(["retry", "send-original", "publish-preview"] as const).map((action) => (
                      <Button
                        key={action}
                        size="sm"
                        variant="secondary"
                        onPress={() => onControl(message.id, action)}
                      >
                        {t(`support.publication.${action}`)}
                      </Button>
                    ))}
                  </div>
                )}
                {message.citations?.map((url) => (
                  <a
                    key={url}
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block break-all text-sm underline"
                  >
                    {url}
                  </a>
                ))}
                {message.attachmentIds?.map((id, index) => (
                  <Button
                    key={id}
                    size="sm"
                    variant="tertiary"
                    onPress={() => void onDownload?.(id)}
                  >
                    <Paperclip size={14} />
                    {t("support.attachment", { number: index + 1 })}
                  </Button>
                ))}
              </div>
              {(onRedact || onTranslate) && !message.redactedAt && (
                <details className="mt-1 text-xs text-muted">
                  <summary className="w-fit cursor-pointer">
                    {t("support.chat.messageActions")}
                  </summary>
                  {onTranslate && message.publishedAt && !message.redactedAt && (
                    <Button size="sm" variant="tertiary" onPress={() => onTranslate(message.id)}>
                      {t("support.translate")}
                    </Button>
                  )}
                  {onRedact && (
                    <Form
                      className="mt-2 flex items-end gap-2"
                      onSubmit={(event) => {
                        event.preventDefault();
                        void onRedact(
                          message.id,
                          String(new FormData(event.currentTarget).get("reason") ?? "")
                        );
                      }}
                    >
                      <TextField name="reason" isRequired>
                        <Label>{t("support.redactReason")}</Label>
                        <Input maxLength={1000} />
                      </TextField>
                      <Button type="submit" size="sm" variant="danger">
                        {t("support.redact")}
                      </Button>
                    </Form>
                  )}
                </details>
              )}
            </article>
          </div>
        );
      })}
    </div>
  );
}
