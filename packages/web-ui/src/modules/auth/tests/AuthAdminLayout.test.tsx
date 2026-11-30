/** @jest-environment jsdom */
import { TextDecoder, TextEncoder } from "node:util";
import { act } from "react";
import { createRoot } from "react-dom/client";

Object.assign(globalThis, { TextEncoder, TextDecoder, IS_REACT_ACT_ENVIRONMENT: true });
Object.assign(globalThis, {
  ResizeObserver: class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
});
Object.defineProperty(window, "matchMedia", {
  value: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
});

jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key.replace("web-ui:", "") }),
}));

it("uses the app sidebar for admin links and restores app navigation on exit", async () => {
  const { Link, MemoryRouter, Route, Routes } = await import("react-router");
  const { AppShell } = await import("../../app/components/AppShell");
  const { AuthAdminLayout } = await import("../components/AuthAdminLayout");
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={["/admin/reports/detail"]}>
          <Routes>
            <Route
              element={
                <AppShell
                  sidebar={{
                    header: "Acme",
                    content: <Link to="/">Projects</Link>,
                    footer: "My profile",
                  }}
                />
              }
            >
              <Route index element={<h1>App home</h1>} />
              <Route path="admin">
                <Route
                  element={
                    <AuthAdminLayout
                      enableWaitlist
                      extraLinks={[
                        {
                          to: "reports",
                          label: "Reports",
                          icon: <svg aria-label="Report icon" />,
                        },
                      ]}
                    />
                  }
                >
                  <Route path="reports/*" element={<h1>Daily reports</h1>} />
                  <Route path="/admin/users" element={<h1>User management</h1>} />
                </Route>
              </Route>
            </Route>
          </Routes>
        </MemoryRouter>
      );
    });
    const nav = host.querySelector("nav");
    expect(Array.from(nav?.querySelectorAll("a") ?? [], (a) => a.textContent)).toEqual([
      "auth.admin.users",
      "auth.admin.organizations",
      "auth.admin.waitlist",
      "Reports",
    ]);
    expect(nav?.querySelector('a[aria-current="page"] svg')?.getAttribute("aria-label")).toBe(
      "Report icon"
    );
    expect(host.textContent).not.toContain("Projects");
    expect(host.querySelector("main h1")?.textContent).toBe("Daily reports");
    await act(async () => nav?.querySelector("a")?.click());
    expect(host.querySelector("main h1")?.textContent).toBe("User management");
    const exit = host.querySelector<HTMLAnchorElement>('a[href="/"]');
    expect(exit?.parentElement?.closest('[data-sidebar="footer"]')?.textContent).toBe(
      "auth.admin.backToAppMy profile"
    );
    await act(async () => exit?.click());
    expect(host.querySelector("main h1")?.textContent).toBe("App home");
    expect(host.querySelector('a[href="/"]')?.textContent).toBe("Projects");
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});

it("provides the sidebar for standalone admin routes and accepts existing links without an icon", async () => {
  const { AppConfigProvider } = await import(
    "@m5kdev/frontend/modules/app/components/AppConfigProvider"
  );
  const { MemoryRouter, Route, Routes } = await import("react-router");
  const { AuthAdminLayout } = await import("../components/AuthAdminLayout");
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () => {
      root.render(
        <AppConfigProvider
          config={{ appName: "Acme", appUrl: "http://localhost", serverUrl: "http://localhost" }}
        >
          <MemoryRouter initialEntries={["/admin/billing"]}>
            <Routes>
              <Route
                element={
                  <AuthAdminLayout
                    enableWaitlist={false}
                    extraLinks={[{ label: "Billing", to: "/admin/billing" }]}
                  />
                }
              >
                <Route path="/admin/billing" element={<h1>Billing settings</h1>} />
              </Route>
            </Routes>
          </MemoryRouter>
        </AppConfigProvider>
      );
    });
    expect(host.querySelector("nav")?.textContent).toBe(
      "auth.admin.usersauth.admin.organizationsBilling"
    );
    const billing = host.querySelector('a[aria-current="page"]');
    expect(billing?.textContent).toBe("Billing");
    expect(billing?.querySelector("svg")).not.toBeNull();
    expect(host.querySelector("main h1")?.textContent).toBe("Billing settings");
    expect(host.querySelector('[data-sidebar="footer"] a')?.getAttribute("href")).toBe("/");
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});
