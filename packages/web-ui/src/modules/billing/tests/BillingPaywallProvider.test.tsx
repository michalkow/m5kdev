import { useSession } from "@m5kdev/frontend/modules/auth/hooks/useSession";
import { useUserOrganizations } from "@m5kdev/frontend/modules/auth/hooks/useUserOrganizations";
import { BillingProvider } from "@m5kdev/frontend/modules/billing/components/BillingProvider";
import { fromPartial } from "@total-typescript/shoehorn";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { BillingPaywallProvider } from "../components/BillingPaywallProvider";
import { EntitlementGate } from "../components/EntitlementGate";

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

jest.mock(
  "@m5kdev/frontend/modules/billing/components/BillingProvider",
  () => ({
    BillingProvider: jest.fn(),
  }),
  { virtual: true }
);

const mockStartPortal = jest.fn();
let mockPressPortal: (() => void) | undefined;

jest.mock("../hooks/useBillingActions", () => ({
  useBillingActions: () => ({
    canStart: true,
    isPortalPending: false,
    startPortal: mockStartPortal,
  }),
}));

jest.mock("@m5kdev/frontend/modules/billing/components/EntitlementProvider", () => {
  const { entitlementProviderContext: Context } = jest.requireActual<
    typeof import("@m5kdev/frontend/modules/billing/components/EntitlementProvider")
  >("@m5kdev/frontend/modules/billing/components/EntitlementProvider");
  return {
    EntitlementProvider: ({ children }: { children: ReactNode }) => (
      <Context.Provider
        value={{
          organizationId: "org-unpaid",
          isError: false,
          isPending: false,
          snapshot: {
            organizationId: "org-unpaid",
            allowed: [],
            capabilities: {
              "apps.knowledge": {
                capability: "apps.knowledge",
                allowed: false,
                reason: "missing_capability",
              },
            },
          },
        }}
      >
        <div data-entitlement-provider="true">{children}</div>
      </Context.Provider>
    ),
  };
});

jest.mock("@m5kdev/frontend/modules/auth/hooks/useSession", () => ({
  useSession: jest.fn(),
}));

jest.mock("@m5kdev/frontend/modules/auth/hooks/useUserOrganizations", () => ({
  useUserOrganizations: jest.fn(),
}));

jest.mock("@m5kdev/frontend/modules/auth/auth.lib", () => {
  const authClient = {
    organization: { setActive: jest.fn() },
    admin: { stopImpersonating: jest.fn() },
  };
  return { authClient, getAuthClient: () => authClient };
});

jest.mock(
  "@heroui/react",
  () => {
    function Select({ children }: { children?: ReactNode }) {
      return <div data-organization-select="true">{children}</div>;
    }
    Select.Trigger = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
    Select.Value = () => <span />;
    Select.Indicator = () => <span />;
    Select.Popover = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
    function ListBox({ children }: { children?: ReactNode }) {
      return <div>{children}</div>;
    }
    ListBox.Item = ({ children, textValue }: { children?: ReactNode; textValue?: string }) => (
      <div>{textValue ?? children}</div>
    );
    ListBox.ItemIndicator = () => <span />;
    function Avatar({ children }: { children?: ReactNode }) {
      return <div>{children}</div>;
    }
    Avatar.Image = () => null;
    Avatar.Fallback = ({ children }: { children?: ReactNode }) => <span>{children}</span>;
    function Button({ children, onPress }: { children?: ReactNode; onPress?: () => void }) {
      if (children === "web-ui:billing.portal.addPaymentMethodCta") mockPressPortal = onPress;
      return <button type="button">{children}</button>;
    }
    return {
      Select,
      ListBox,
      Avatar,
      Button,
      Description: ({ children }: { children?: ReactNode }) => <span>{children}</span>,
      Label: ({ children }: { children?: ReactNode }) => <span>{children}</span>,
      Spinner: () => <span>loading</span>,
      toast: { success: jest.fn(), danger: jest.fn() },
    };
  },
  { virtual: true }
);

const mockedBillingProvider = jest.mocked(BillingProvider);

function stubSession(options: { role?: string; impersonatedBy?: string | null }): void {
  jest.mocked(useSession).mockReturnValue({
    signOut: jest.fn(),
    registerSession: jest.fn(),
    data: fromPartial<NonNullable<ReturnType<typeof useSession>["data"]>>({
      user: {
        name: "Ada",
        email: "ada@example.com",
        role: options.role ?? "user",
      },
      session: {
        userId: "user-1",
        activeOrganizationId: "org-unpaid",
        impersonatedBy: options.impersonatedBy ?? null,
      },
    }),
    isLoading: false,
  });
}

function stubOrganizations(count: 1 | 2): void {
  const organizations = [
    { id: "org-unpaid", name: "Unpaid Co", type: "workspace", logo: null },
    { id: "org-paid", name: "Paid Co", type: "workspace", logo: null },
  ].slice(0, count);
  jest.mocked(useUserOrganizations).mockReturnValue(
    fromPartial<ReturnType<typeof useUserOrganizations>>({
      data: organizations,
      isLoading: false,
    })
  );
}

function renderPaywall(options?: { skipPlanCheck?: boolean }): string {
  return renderToStaticMarkup(
    <MemoryRouter>
      <BillingPaywallProvider
        skipPlanCheck={options?.skipPlanCheck}
        planPage={<div>Plan page</div>}
      >
        <div>App shell</div>
        <EntitlementGate capabilities={["apps.knowledge"]} denied={<div>Denied</div>}>
          <div>Allowed despite skipPlanCheck</div>
        </EntitlementGate>
      </BillingPaywallProvider>
    </MemoryRouter>
  );
}

describe("BillingPaywallProvider", () => {
  beforeEach(() => {
    mockStartPortal.mockClear();
    mockPressPortal = undefined;
    mockedBillingProvider
      .mockReset()
      .mockImplementation(({ planPage, children, skipPlanCheck }) =>
        skipPlanCheck ? children : planPage
      );
    stubSession({ role: "user" });
    stubOrganizations(2);
  });

  it("shows Organization Select and the Plan page when the paywall is up", () => {
    const markup = renderPaywall();
    expect(markup).toContain("Plan page");
    expect(markup).toContain("Unpaid Co");
    expect(markup).toContain("Paid Co");
    expect(markup).not.toContain("App shell");
    expect(markup).not.toContain("data-entitlement-provider");
  });

  it("passes a Billing Portal payment-method page into BillingProvider", () => {
    mockedBillingProvider.mockImplementationOnce(({ paymentMethodPage }) => paymentMethodPage);
    const markup = renderPaywall();
    expect(markup).toContain("web-ui:billing.portal.addPaymentMethodCta");
    mockPressPortal?.();
    expect(mockStartPortal).toHaveBeenCalledTimes(1);
    expect(markup).not.toContain("Plan page");
  });

  it("hides Organization Select when the User has one Membership", () => {
    stubOrganizations(1);
    const markup = renderPaywall();
    expect(markup).toContain("Plan page");
    expect(markup).not.toContain("Unpaid Co");
  });

  it("renders children without Plan-page chrome when skipPlanCheck is set", () => {
    const markup = renderPaywall({ skipPlanCheck: true });
    expect(markup).toContain("App shell");
    expect(markup).not.toContain("Plan page");
    expect(markup).not.toContain("Unpaid Co");
    expect(markup).not.toContain("/admin");
    expect(markup).toContain("data-entitlement-provider");
    expect(markup).toContain("Denied");
    expect(markup).not.toContain("Allowed despite skipPlanCheck");
  });

  it("renders children without Plan-page chrome when BillingProvider would show the app", () => {
    mockedBillingProvider.mockImplementation(({ children }) => children);
    stubSession({ role: "admin" });
    const markup = renderPaywall();
    expect(markup).toContain("App shell");
    expect(markup).not.toContain("Plan page");
    expect(markup).not.toContain("Unpaid Co");
    expect(markup).not.toContain('href="/admin"');
  });

  it("shows an Admin panel link for User-role admin on their own session", () => {
    stubSession({ role: "admin" });
    const markup = renderPaywall();
    expect(markup).toContain('href="/admin"');
    expect(markup).toContain("web-ui:billing.paywall.admin");
    expect(markup).not.toContain("web-ui:impersonating.message");
  });

  it("hides the Admin panel link for a Member", () => {
    stubSession({ role: "user" });
    const markup = renderPaywall();
    expect(markup).not.toContain('href="/admin"');
  });

  it("shows the impersonation banner and hides the Admin panel link while impersonating", () => {
    stubSession({ role: "admin", impersonatedBy: "admin-1" });
    const markup = renderPaywall();
    expect(markup).toContain("web-ui:impersonating.message");
    expect(markup).not.toContain('href="/admin"');
  });
});
