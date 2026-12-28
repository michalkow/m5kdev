import { useNotificationInbox } from "@m5kdev/frontend/modules/notification/hooks/useNotificationInbox";
import { useTranslation } from "react-i18next";
import type { NotificationInboxPanelProps } from "../components/NotificationInboxPanel";

export type InboxTriggerProps = Pick<NotificationInboxPanelProps, "renderRow" | "enablePush">;

export function useInboxTrigger({ renderRow, enablePush }: InboxTriggerProps) {
  const { t } = useTranslation("web-ui");
  const inbox = useNotificationInbox();
  const count = inbox.notifications.filter((row) => row.readAt == null).length;
  const title = t("notification.inbox.title");
  return {
    title,
    ariaLabel: count > 0 ? t("notification.inbox.triggerAriaUnread", { count }) : title,
    badge: count > 9 ? "9+" : count > 0 ? String(count) : null,
    panelProps: { ...inbox, renderRow, enablePush },
  };
}
