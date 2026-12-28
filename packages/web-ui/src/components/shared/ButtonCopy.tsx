import { toast } from "sonner";
import { CopyButtonContent, useCopyButton } from "../../internal/copyButton";
import { cn } from "../../lib/utils";
import { Button, type ButtonProps } from "../ui/button";

export function ButtonCopy({
  text,
  notificationTimeout = 1000,
  iconOnly = false,
  ...props
}: ButtonProps & { text: string; notificationTimeout?: number; iconOnly?: boolean }) {
  const { isCopied, handleCopy } = useCopyButton(text, notificationTimeout, toast);

  return (
    <Button
      variant="outline"
      size="sm"
      onClick={handleCopy}
      className={cn(isCopied ? "bg-green-200 hover:bg-green-300" : "", iconOnly ? "" : "gap-1")}
      {...props}
    >
      <CopyButtonContent isCopied={isCopied} iconOnly={iconOnly} />
    </Button>
  );
}
