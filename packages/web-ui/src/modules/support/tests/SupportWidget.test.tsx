/** @jest-environment jsdom */

import { Button } from "@heroui/react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { SupportWidget } from "../components/SupportWidget";

Object.assign(globalThis, {
  IS_REACT_ACT_ENVIRONMENT: true,
  CSS: { escape: (value: string) => value.replaceAll(":", "\\:") },
});
jest.mock("@m5kdev/frontend/modules/support/hooks/useSupport", () => ({
  useSupport: () => ({ cases: [], filters: {}, isLoading: true }),
}));
jest.mock("@m5kdev/frontend/modules/support/hooks/useSupportWidget", () => ({
  useSupportWidget: () => ({ unreadCount: 3 }),
}));
jest.mock("@m5kdev/frontend/modules/auth/hooks/useAuthAdmin", () => ({}));
jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    i18n: { language: "en" },
    t: (key: string, options?: { count: number }) =>
      key === "support.unreadTrigger" ? `Support: ${options?.count} unread` : key,
  }),
}));

it("keeps the unread badge and accessible name when the visible label is removed", async () => {
  const host = document.createElement("div");
  const root = createRoot(host);
  try {
    await act(async () => root.render(<SupportWidget />));
    expect(host.querySelector("button")?.textContent).toContain("support.title");
    await act(async () => root.render(<SupportWidget trigger="icon" />));
    const button = host.querySelector("button");
    expect(button?.textContent?.trim()).toBe("3");
    expect(button?.getAttribute("aria-label")).toBe("Support: 3 unread");
    expect(button?.querySelector("svg")).not.toBeNull();
  } finally {
    await act(async () => root.unmount());
  }
});

it("opens the support panel from a replacement button and reports when it closes", async () => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () =>
      root.render(
        <SupportWidget
          trigger={({ isOpen, unreadCount, ariaLabel }) => (
            <Button variant="secondary" aria-label={isOpen ? "Close" : ariaLabel}>
              {isOpen ? "Close" : `Support (${unreadCount})`}
            </Button>
          )}
        />
      )
    );
    const button = host.querySelector("button");
    expect(button?.textContent).toBe("Support (3)");
    expect(button?.getAttribute("aria-label")).toBe("Support: 3 unread");
    await act(async () => button?.click());
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
    expect(button?.textContent).toBe("Close");
    await act(async () =>
      document.querySelector<HTMLButtonElement>('[aria-label="support.close"]')?.click()
    );
    expect(button?.textContent).toBe("Support (3)");
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});
