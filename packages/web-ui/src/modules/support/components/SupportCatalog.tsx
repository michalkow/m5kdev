import { Button, Form, Input, Label, TextField } from "@heroui/react";
import { useTranslation } from "react-i18next";
import type { SupportState } from "./SupportInbox";
export function SupportCatalog({ state }: { state: SupportState }) {
  const { t } = useTranslation("web-ui");
  return (
    <section className="rounded-2xl border border-border bg-surface p-4">
      <h3 className="mb-3 font-semibold">{t("support.chat.library")}</h3>{" "}
      <Form
        onSubmit={(event) => {
          event.preventDefault();
          if (state.savingCatalog) return;
          const form = event.currentTarget;
          const data = new FormData(form, (event.nativeEvent as SubmitEvent).submitter);
          void state
            .saveCatalog({
              kind: data.get("kind") === "reply" ? "reply" : "tag",
              name: String(data.get("name") ?? ""),
              body: String(data.get("body") ?? "") || undefined,
              remove: false,
            })
            .then(() => form.reset())
            .catch(() => {
              /* The shared mutation error remains visible and the draft is retained. */
            });
        }}
        className="grid gap-2"
      >
        <TextField isDisabled={state.savingCatalog} name="name" isRequired>
          <Label>{t("support.catalogName")}</Label>
          <Input maxLength={120} />
        </TextField>
        <TextField isDisabled={state.savingCatalog} name="body">
          <Label>{t("support.savedReply")}</Label>
          <Input maxLength={20000} />
        </TextField>
        <div className="flex gap-2">
          <Button isDisabled={state.savingCatalog} type="submit" name="kind" value="tag" size="sm">
            {t("support.addTag")}
          </Button>
          <Button
            isDisabled={state.savingCatalog}
            type="submit"
            name="kind"
            value="reply"
            size="sm"
          >
            {t("support.addReply")}
          </Button>
        </div>
        {state.savingCatalog && (
          <span role="status" className="text-xs text-muted">
            {t("common.saving")}
          </span>
        )}
      </Form>
    </section>
  );
}
