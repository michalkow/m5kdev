import { Button } from "@heroui/react";
import type { useSupport } from "@m5kdev/frontend/modules/support/hooks/useSupport";
import { useSupportSettingsEditor } from "@m5kdev/frontend/modules/support/hooks/useSupportSettingsEditor";
import { type ComponentType, type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";

type State = ReturnType<typeof useSupport>;
type Settings = NonNullable<State["settings"]>;
type Revision = { snapshot?: Settings; draft?: Settings };
type Reset = (snapshot: Settings, draft?: Settings) => void;

export interface SettingsFormProps {
  state: State;
  editor: ReturnType<typeof useSupportSettingsEditor>;
  onReset: Reset;
}

interface Props {
  state: State;
  form: ComponentType<SettingsFormProps>;
}

export function SettingsRevision(props: Props) {
  const [reset, setReset] = useState<Revision & { generation: number }>({ generation: 0 });
  return (
    <RevisionEditor
      key={reset.generation}
      {...props}
      snapshot={reset.snapshot}
      draft={reset.draft}
      onReset={(snapshot, draft) =>
        setReset((current) => ({ generation: current.generation + 1, snapshot, draft }))
      }
    />
  );
}

function RevisionEditor({
  state,
  form: Form,
  snapshot,
  draft,
  onReset,
}: Props & Revision & { onReset: Reset }) {
  const editor = useSupportSettingsEditor(
    snapshot
      ? { ...snapshot, workingLocale: state.settings?.workingLocale ?? snapshot.workingLocale }
      : state.settings,
    state.saveSettings,
    state.refreshSettings,
    draft
  );
  return <Form state={state} editor={editor} onReset={onReset} />;
}

export function SettingsConflict({
  editor,
  onReset,
  children,
  standalone = false,
}: Pick<SettingsFormProps, "editor" | "onReset"> & { children: ReactNode; standalone?: boolean }) {
  const { t } = useTranslation("web-ui");
  const { accepted, reconciliation, isSaving } = editor;
  const actions = reconciliation === "review" && accepted && (
    <>
      <Button onPress={() => onReset(accepted, editor.getDraftSettings())}>
        {t("support.settings.keepEdits")}
      </Button>
      <Button onPress={() => onReset(accepted)}>{t("support.settings.discardEdits")}</Button>
    </>
  );
  const controls =
    reconciliation === "conflict" ? (
      <>
        <p>{t("support.settings.conflict")}</p>
        <Button isDisabled={isSaving} isPending={isSaving} onPress={() => void editor.refresh()}>
          {t("support.settings.loadCurrent")}
        </Button>
      </>
    ) : reconciliation === "review" ? (
      <>
        <p>{t("support.settings.review")}</p>
        {children}
        {standalone ? actions : <div className="flex gap-2">{actions}</div>}
      </>
    ) : null;

  return (
    <>
      {editor.error && <p role="alert">{editor.error}</p>}
      {standalone || !controls ? (
        controls
      ) : (
        <section
          className="my-3 grid gap-2"
          role={reconciliation === "conflict" ? "status" : undefined}
        >
          {controls}
        </section>
      )}
    </>
  );
}
