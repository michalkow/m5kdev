import { Button, Popover } from "@heroui/react";
import { BellIcon } from "lucide-react";
import type { ReactNode } from "react";
import { type InboxTriggerProps, useInboxTrigger } from "../hooks/useInboxTrigger";
import {
  NotificationInboxPanel,
  type NotificationInboxRowRenderProps,
} from "./NotificationInboxPanel";

export type { NotificationInboxRowRenderProps };

export interface NotificationInboxProps extends InboxTriggerProps {}

export function NotificationInbox(props: NotificationInboxProps = {}): ReactNode {
  const { ariaLabel, badge, panelProps } = useInboxTrigger(props);

  return (
    <Popover>
      <Popover.Trigger>
        <Button isIconOnly variant="ghost" className="relative" aria-label={ariaLabel}>
          <BellIcon className="size-4" />
          {badge ? (
            <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-medium text-danger-foreground">
              {badge}
            </span>
          ) : null}
        </Button>
      </Popover.Trigger>
      <Popover.Content placement="bottom end" className="w-80">
        <Popover.Dialog className="p-0">
          <NotificationInboxPanel {...panelProps} />
        </Popover.Dialog>
      </Popover.Content>
    </Popover>
  );
}
