import { Button, type ButtonProps, toast } from "@heroui/react";
import { CopyButtonContent, useCopyButton } from "../internal/copyButton";

export function CopyButton({
  text,
  notificationTimeout = 1000,
  isIconOnly,
  onCopy,
  ...props
}: ButtonProps & { text: string; notificationTimeout?: number; onCopy?: () => void }) {
  const { isCopied, handleCopy } = useCopyButton(
    text,
    notificationTimeout,
    { success: toast.success, error: toast.danger },
    onCopy
  );

  return (
    <Button isIconOnly={isIconOnly} onPress={handleCopy} {...props}>
      <CopyButtonContent isCopied={isCopied} iconOnly={isIconOnly} />
    </Button>
  );
}
