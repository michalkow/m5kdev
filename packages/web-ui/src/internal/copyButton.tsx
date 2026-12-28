import { CheckCircle, Copy } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

interface CopyNotifications {
  success: (message: string) => void;
  error: (message: string) => void;
}

export function useCopyButton(
  text: string,
  notificationTimeout: number,
  notifications: CopyNotifications,
  onCopy?: () => void
) {
  const { t } = useTranslation();
  const [isCopied, setIsCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await window.navigator.clipboard.writeText(text);
      setIsCopied(true);
      onCopy?.();
      notifications.success(t("web-ui:common.copySuccess"));
      setTimeout(() => setIsCopied(false), notificationTimeout);
    } catch (error) {
      notifications.error(t("web-ui:common.copyError"));
      console.error(error);
    }
  };

  return { isCopied, handleCopy };
}

export function CopyButtonContent({
  isCopied,
  iconOnly,
}: {
  isCopied: boolean;
  iconOnly?: boolean;
}) {
  const { t } = useTranslation();
  const Icon = isCopied ? CheckCircle : Copy;
  return (
    <>
      <Icon className="h-4 w-4" />
      {!iconOnly && t(isCopied ? "web-ui:common.copied" : "web-ui:common.copy")}
    </>
  );
}
