import { Button, TextArea } from "@heroui/react";
import {
  CornerDownLeft,
  FileText,
  LockKeyhole,
  MessageCircle,
  Paperclip,
  Send,
  X,
} from "lucide-react";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { type ChatDraft, type ChatDrafts, freshChatDraft } from "../../../hooks/useChatDrafts";
import type { SupportState } from "./SupportInbox";
import { SupportPersonPicker } from "./SupportPersonPicker";

export function SupportComposer({
  state,
  admin,
  drafts,
}: {
  state: SupportState;
  admin: boolean;
  drafts: ChatDrafts;
}) {
  const { t } = useTranslation("web-ui");
  const id = state.selectedId;
  const draft = drafts.drafts[id ?? "new"] ?? freshChatDraft(id);
  const change = (patch: Partial<ChatDraft>) =>
    drafts.update(id, (current) => ({ ...current, ...patch }));
  const picker = useRef<HTMLInputElement>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const [dragging, setDragging] = useState(false);
  const internal = admin && !!state.selectedId && draft.internal;
  const field = internal ? "note" : "reply";
  const body = draft[field];
  const mode = internal ? "internal" : "public";
  const files = state.filesFor(mode);
  const failures = state.failedUploadsFor(mode);
  const upload = (selected: File[]) => {
    if (!selected.length) return;
    change({});
    void state.uploadFiles(selected, mode);
  };
  const canAttach = !!state.selectedId && !state.isPending;
  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const filesText = files.map((file) => file.name).join(", ");
    const text = body.trim() || filesText;
    if (
      failures.length ||
      !text ||
      state.isPending ||
      (admin && !state.selectedId && !draft.recipient)
    )
      return;
    const submitted = draft;
    const confirmed = () => {
      drafts.update(id, (current) => {
        if (current !== submitted) return current;
        return id
          ? { ...current, [field]: "", internal: false, preview: false }
          : freshChatDraft(null);
      });
    };
    const sent = id
      ? await state.sendMessage(text, mode, !internal && draft.preview, confirmed)
      : await state.createCase(undefined, text, admin ? draft.recipient : undefined, confirmed);
    if (sent) area.current?.focus();
  };
  return (
    <form
      aria-label={t("support.message")}
      onDragOver={(e) => {
        if (canAttach && e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          setDragging(true);
        }
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        setDragging(false);
        if (canAttach) upload(Array.from(e.dataTransfer.files));
      }}
      onSubmit={submit}
      className="shrink-0 border-t border-border/70 bg-surface p-3 sm:p-4"
    >
      {admin && !state.selectedId && (
        <div className="mb-3 grid gap-1">
          <span className="text-xs font-semibold">{t("support.chat.to")}</span>
          <SupportPersonPicker
            initial={draft.recipientName}
            onChoose={(recipient, recipientName) =>
              change({ recipient, recipientName: recipientName ?? "" })
            }
          />
        </div>
      )}
      <div
        className={`rounded-2xl border transition-colors has-[textarea:focus]:border-accent ${dragging ? "border-accent bg-accent/10" : internal ? "border-warning/60 bg-warning/10" : "border-border bg-background/70"}`}
      >
        {admin && state.selectedId && (
          <div className="flex gap-1 px-2 pt-2">
            {([false, true] as const).map((note) => (
              <Button
                key={String(note)}
                size="sm"
                variant={internal === note ? "secondary" : "tertiary"}
                aria-pressed={internal === note}
                isDisabled={state.isPending}
                onPress={() => change({ internal: note })}
              >
                {note ? <LockKeyhole size={13} /> : <MessageCircle size={13} />}
                {t(note ? "support.chat.note" : "support.chat.reply")}
              </Button>
            ))}
          </div>
        )}
        <TextArea
          ref={area}
          name="body"
          aria-label={t(internal ? "support.internalNote" : "support.message")}
          placeholder={t(
            internal
              ? "support.chat.notePlaceholder"
              : state.selectedId
                ? "support.chat.replyPlaceholder"
                : "support.chat.startPlaceholder"
          )}
          maxLength={20000}
          rows={2}
          value={body}
          onChange={(e) => change({ [field]: e.target.value })}
          onPaste={(e) => {
            if (canAttach && e.clipboardData.files.length) {
              e.preventDefault();
              upload(Array.from(e.clipboardData.files));
            }
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            }
          }}
          className="block min-h-16 w-full resize-none rounded-none border-0 bg-transparent px-3 py-2.5 text-sm shadow-none outline-none focus:ring-0 focus-visible:outline-none"
        />
        {files.length > 0 && (
          <ul className="flex flex-wrap gap-1 px-3 pb-2">
            {files.map((file) => (
              <li
                key={file.id}
                className="flex max-w-full items-center gap-1 rounded-lg bg-default px-2 text-xs"
              >
                <FileText size={13} />
                <span className="truncate">{file.name}</span>
                <Button
                  isIconOnly
                  variant="tertiary"
                  size="sm"
                  className="size-6"
                  aria-label={t("support.chat.removeFile", { name: file.name })}
                  isDisabled={state.isPending}
                  onPress={() => {
                    change({});
                    state.removeAttachment(file.id, mode);
                  }}
                >
                  <X size={12} />
                </Button>
              </li>
            ))}
          </ul>
        )}
        {failures.map((entry) => (
          <div key={entry.key} role="alert" className="flex items-center gap-1 px-3 pb-2 text-xs">
            <span className="min-w-0 flex-1 break-words">
              {t("support.chat.uploadFailed", { name: entry.file.name })}
            </span>
            <Button
              size="sm"
              variant="secondary"
              isDisabled={state.isPending}
              onPress={() => {
                change({});
                void state.retryUpload(entry, mode);
              }}
            >
              {t("support.retry")}
            </Button>
            <Button
              size="sm"
              variant="tertiary"
              isDisabled={state.isPending}
              onPress={() => {
                change({});
                state.dismissUpload(entry.key, mode);
              }}
            >
              {t("support.chat.dismiss")}
            </Button>
          </div>
        ))}
        <div className="flex flex-wrap items-center gap-1 px-2 pb-2">
          {state.selectedId && (
            <>
              <input
                ref={picker}
                hidden
                type="file"
                multiple
                accept="image/jpeg,image/png,image/webp,application/pdf,text/plain,.log"
                onChange={(e) => {
                  upload(Array.from(e.target.files ?? []));
                  e.target.value = "";
                }}
              />
              <Button
                isIconOnly
                variant="tertiary"
                size="sm"
                aria-label={t("support.attachFiles")}
                isDisabled={!canAttach}
                onPress={() => picker.current?.click()}
              >
                <Paperclip size={17} />
              </Button>
            </>
          )}
          {state.isUploading && (
            <span role="status" className="text-xs text-muted">
              {t("support.chat.uploading")}
            </span>
          )}
          {admin && state.selectedId && !!state.catalog?.replies.length && (
            <select
              aria-label={t("support.chat.saved")}
              value=""
              className="max-w-32 rounded bg-transparent text-xs"
              onChange={(e) => {
                const reply = state.catalog?.replies.find((r) => r.id === e.target.value);
                if (reply) change({ [field]: body ? `${body}\n${reply.body}` : reply.body });
              }}
            >
              <option value="">{t("support.chat.saved")}</option>
              {state.catalog.replies.map((reply) => (
                <option value={reply.id} key={reply.id}>
                  {reply.title}
                </option>
              ))}
            </select>
          )}
          {admin && state.selectedId && !internal && state.settings?.translation.enabled && (
            <label className="flex items-center gap-1 text-xs text-muted">
              <input
                type="checkbox"
                checked={draft.preview}
                onChange={(e) => change({ preview: e.target.checked })}
              />
              {t("support.chat.preview")}
            </label>
          )}
          <Button
            type="submit"
            size="sm"
            variant="primary"
            className="ms-auto rounded-xl px-3"
            aria-label={t(internal ? "support.addNote" : "support.send")}
            isDisabled={
              state.isPending ||
              failures.length > 0 ||
              (!body.trim() && !files.length) ||
              (admin && !state.selectedId && !draft.recipient)
            }
          >
            {internal ? <LockKeyhole size={14} /> : <Send size={14} />}{" "}
            {t(
              state.isPending
                ? "support.sending"
                : internal
                  ? "support.addNote"
                  : "support.chat.send"
            )}
          </Button>
        </div>
      </div>
      {admin && (
        <p className="mt-1.5 flex items-center justify-end gap-1 text-[11px] text-muted">
          <CornerDownLeft size={11} />
          {t("support.chat.enterHint")}
        </p>
      )}
    </form>
  );
}
