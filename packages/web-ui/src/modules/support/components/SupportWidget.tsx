import { Button, Popover } from "@heroui/react";
import { useSupport } from "@m5kdev/frontend/modules/support/hooks/useSupport";
import { useSupportWidget } from "@m5kdev/frontend/modules/support/hooks/useSupportWidget";
import { ChevronDown, MessageCircle } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useChatDrafts } from "../../../hooks/useChatDrafts";
import { SupportPanelView } from "./SupportPanel";

export function SupportWidget({
  source = "web",
  hidden = false,
}: {
  source?: string;
  hidden?: boolean;
} = {}) {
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
  return (
    <aside className="fixed bottom-4 end-4 z-40">
      <Popover isOpen={open} onOpenChange={setOpen}>
        <Button
          variant="primary"
          className="relative h-12 gap-2 rounded-full px-4 shadow-lg"
          aria-label={
            unreadCount ? t("support.unreadTrigger", { count: unreadCount }) : t("support.title")
          }
        >
          {open ? <ChevronDown size={20} /> : <MessageCircle size={20} />} {t("support.title")}
          {unreadCount > 0 && (
            <span className="rounded-full bg-surface px-1.5 text-xs font-semibold text-foreground">
              {unreadCount}
            </span>
          )}
        </Button>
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
