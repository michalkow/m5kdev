import { Chip, Popover, Tooltip } from "@heroui/react";
import { BellIcon } from "lucide-react";
import type { ReactNode } from "react";
import { useSidebar } from "../../../components/Sidebar";
import { cn } from "../../../lib/utils";
import { type InboxTriggerProps, useInboxTrigger } from "../hooks/useInboxTrigger";
import { NotificationInboxPanel } from "./NotificationInboxPanel";

export interface NotificationSidebarInboxProps extends InboxTriggerProps {}

export function NotificationSidebarInbox(props: NotificationSidebarInboxProps = {}): ReactNode {
  const { open } = useSidebar();
  const { ariaLabel, badge, title, panelProps } = useInboxTrigger(props);

  const trigger = (
    <Popover.Trigger>
      <button
        type="button"
        aria-label={ariaLabel}
        className={cn(
          "relative flex items-center gap-2 rounded-xl border border-border bg-default-100 text-left text-sm text-surface-foreground transition-colors",
          "hover:bg-default-200",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-default-400",
          open ? "h-10 w-full px-3" : "size-8 justify-center p-0"
        )}
      >
        <BellIcon className="size-4 shrink-0 text-default-600" />
        {open ? (
          <>
            <span className="min-w-0 flex-1 truncate font-medium">{title}</span>
            {badge ? (
              <Chip color="danger" size="sm" variant="soft">
                {badge}
              </Chip>
            ) : null}
          </>
        ) : badge ? (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-medium text-danger-foreground">
            {badge}
          </span>
        ) : null}
      </button>
    </Popover.Trigger>
  );

  return (
    <div className={cn("px-2", open ? "w-full" : "flex justify-center px-0")}>
      <Popover>
        {open ? (
          trigger
        ) : (
          <Tooltip>
            <Tooltip.Trigger>{trigger}</Tooltip.Trigger>
            <Tooltip.Content placement="right">{title}</Tooltip.Content>
          </Tooltip>
        )}
        <Popover.Content placement={open ? "bottom start" : "right"} className="w-80">
          <Popover.Dialog className="p-0">
            <NotificationInboxPanel {...panelProps} />
          </Popover.Dialog>
        </Popover.Content>
      </Popover>
    </div>
  );
}
