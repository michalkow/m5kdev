import { Button } from "@heroui/react";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";

export function SupportHandlingStatus({
  handling,
  requestHuman,
}: {
  readonly handling: "ai" | "human";
  readonly requestHuman: () => void;
}): ReactElement {
  const { t } = useTranslation("web-ui");
  return (
    <div
      role="status"
      className="flex shrink-0 items-center justify-between gap-2 border-t border-border px-3 py-2 text-xs text-muted"
    >
      {handling === "human" ? (
        t("support.humanHandoff")
      ) : (
        <>
          {t("support.author.ai")}
          <Button size="sm" variant="tertiary" onPress={requestHuman}>
            {t("support.talkToPerson")}
          </Button>
        </>
      )}
    </div>
  );
}
