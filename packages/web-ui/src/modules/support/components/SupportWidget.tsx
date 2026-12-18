import { Button, Popover } from "@heroui/react";
import { useSupport } from "@m5kdev/frontend/modules/support/hooks/useSupport";
import { useSupportWidget } from "@m5kdev/frontend/modules/support/hooks/useSupportWidget";
import { ChevronDown, MessageCircle } from "lucide-react";
import { type ReactElement, useState } from "react";
import { useTranslation } from "react-i18next";
import { useChatDrafts } from "../../../hooks/useChatDrafts";
import { cn } from "../../../lib/utils";
import { SupportPanelView } from "./SupportPanel";

export type SupportWidgetTriggerProps = {
  readonly isOpen: boolean;
  readonly unreadCount: number;
  readonly ariaLabel: string;
};

export function SupportWidget({
  source = "web",
  hidden = false,
  trigger = "icon-text",
}: {
  source?: string;
  hidden?: boolean;
  trigger?: "icon" | "icon-text" | ((props: SupportWidgetTriggerProps) => ReactElement);
} = {}): ReactElement | null {
  const [open, setOpen] = useState(false);
  const state = useSupport(false, open && !hidden, { source });
  const drafts = useChatDrafts();
  const { t } = useTranslation("web-ui");
  const { unreadCount } = useSupportWidget({
    isOpen: open && !hidden,
    enabled: !hidden,
    onClose: () => setOpen(false),
  });
  if (hidden) return null;
  const ariaLabel = unreadCount
    ? t("support.unreadTrigger", { count: unreadCount })
    : t("support.title");
  const iconOnly = trigger === "icon";
  return (
    <aside className="fixed bottom-4 end-4 z-40">
      <Popover isOpen={open} onOpenChange={setOpen}>
        {typeof trigger === "function" ? (
          trigger({ isOpen: open, unreadCount, ariaLabel })
        ) : (
          <Button
            variant="primary"
            isIconOnly={iconOnly}
            className={cn(
              "relative rounded-full shadow-lg",
              iconOnly ? "size-12 overflow-visible" : "h-12 gap-2 px-4"
            )}
            aria-label={ariaLabel}
          >
            {open ? <ChevronDown size={20} /> : <MessageCircle size={20} />}
            {!iconOnly && t("support.title")}
            {unreadCount > 0 && (
              <span
                className={cn(
                  "rounded-full bg-surface px-1.5 text-xs font-semibold text-foreground",
                  iconOnly && "absolute -end-1 -top-1"
                )}
              >
                {unreadCount}
              </span>
            )}
          </Button>
        )}
        <Popover.Content
          placement="top end"
          className="w-[24rem] max-w-[calc(100vw-1.5rem)] overflow-hidden rounded-3xl border border-border p-0 shadow-2xl"
        >
          <Popover.Dialog aria-label={t("support.title")} className="p-0">
            <SupportPanelView state={state} drafts={drafts} onClose={() => setOpen(false)} />
          </Popover.Dialog>
        </Popover.Content>
      </Popover>
    </aside>
  );
}
