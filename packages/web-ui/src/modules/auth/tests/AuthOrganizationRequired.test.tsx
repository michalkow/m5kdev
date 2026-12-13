/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { AuthOrganizationRequired } from "../components/AuthOrganizationRequired";

const mockOptions = jest.fn();
const mockCreate = jest.fn();
const mockActivate = jest.fn();
const mockRegisterSession = jest.fn();
const mockSignOut = jest.fn();
let mockSession: {
  user: { emailVerified: boolean };
  session: { activeOrganizationId: string | null };
};

jest.mock("@m5kdev/frontend/modules/auth/hooks/useSession", () => ({
  useSession: () => ({
    data: mockSession,
    registerSession: mockRegisterSession,
    signOut: mockSignOut,
  }),
}));
jest.mock("@m5kdev/frontend/modules/auth/hooks/useAuthClient", () => ({
  useAuthClient: () => ({ organization: { setActive: mockActivate } }),
}));
jest.mock("@m5kdev/frontend/modules/app/hooks/useAppTrpc", () => ({
  useAppTRPC: () => ({
    auth: {
      getOrganizationSignupOptions: {
        queryOptions: (_input: unknown, options: object) => ({
          queryKey: ["signup"],
          queryFn: mockOptions,
          ...options,
        }),
      },
      createSignupOrganization: { mutationOptions: () => ({ mutationFn: mockCreate }) },
      listUserOrganizations: { queryFilter: () => ({ queryKey: ["organizations"] }) },
    },
  }),
}));
jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, values?: { organizationName?: string }) =>
      values?.organizationName ? `${key}: ${values.organizationName}` : key,
  }),
}));
jest.mock("@heroui/react", () => {
  const Box = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
  const Card = Object.assign(Box, { Header: Box, Title: Box, Description: Box, Content: Box });
  const Alert = Object.assign(Box, { Content: Box, Description: Box });
  return {
    Card,
    Alert,
    Button: ({
      children,
      variant,
      onPress,
      isDisabled,
      isPending,
      type = "button",
    }: {
      children: ReactNode;
      variant: string;
      onPress?: () => void;
      isDisabled?: boolean;
      isPending?: boolean;
      type?: "button" | "submit";
    }) => (
      <button
        type={type}
        data-variant={variant}
        onClick={onPress}
        disabled={isDisabled || isPending}
      >
        {children}
      </button>
    ),
    Form: ({ children, onSubmit }: { children: ReactNode; onSubmit: () => void }) => (
      <form onSubmit={onSubmit}>{children}</form>
    ),
    TextField: Box,
    Label: Box,
    Input: () => <input name="name" />,
    FieldError: () => null,
  };
});

let root: Root;
let container: HTMLDivElement;
let client: QueryClient;
async function settle(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
}
function button(text: string): HTMLButtonElement {
  const found = [...container.querySelectorAll("button")].find((item) =>
    item.textContent?.includes(text)
  );
  if (!found) throw new Error(`Button missing: ${text}`);
  return found;
}
beforeEach(() => {
  Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", { value: true, writable: true });
  jest.clearAllMocks();
  mockSession = { user: { emailVerified: true }, session: { activeOrganizationId: null } };
  mockOptions.mockResolvedValue({
    organizations: [],
    invitations: [
      {
        id: "first",
        organizationId: "workplace",
        name: "Invited workplace",
        role: "member",
        url: "https://app.example.test/organization/accept-invitation?id=first&experienceFlow=proof",
      },
      {
        id: "second",
        organizationId: "second-workplace",
        name: "Second workplace",
        role: "member",
        url: "https://app.example.test/organization/accept-invitation?id=second&experienceFlow=proof",
      },
    ],
    billingRequired: true,
  });
  mockCreate.mockResolvedValue({ id: "new-organization" });
  mockActivate.mockResolvedValue({ error: null });
  mockRegisterSession.mockResolvedValue(undefined);
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  client.clear();
  container.remove();
});
async function render(): Promise<void> {
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <AuthOrganizationRequired>
          <p>Application</p>
        </AuthOrganizationRequired>
      </QueryClientProvider>
    )
  );
  await settle();
}

it("offers each invitation as primary and new-organization signup as secondary before the app", async () => {
  await render();
  expect(container.textContent).not.toContain("Application");
  expect(button("join: Invited workplace").dataset.variant).toBe("primary");
  expect(button("join: Second workplace").dataset.variant).toBe("primary");
  expect(button("organizationSignup.create").dataset.variant).toBe("secondary");
  expect(container.textContent).toContain("auth.organizationSignup.billing");
  expect(mockCreate).not.toHaveBeenCalled();
});

it("creates an Organization only after the secondary action and explicit form submission, then refreshes uncached", async () => {
  await render();
  await act(async () => button("organizationSignup.create").click());
  const input = container.querySelector("input");
  if (!input) throw new Error("Name input missing");
  input.value = "My workplace";
  await act(async () =>
    container
      .querySelector("form")
      ?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }))
  );
  await settle();
  expect(mockCreate).toHaveBeenCalledWith({ name: "My workplace" });
  expect(mockActivate).toHaveBeenCalledWith({ organizationId: "new-organization" });
  expect(mockRegisterSession).toHaveBeenCalledWith(undefined, { disableCookieCache: true });
});

it("does not reveal invitations to an unverified User", async () => {
  mockSession.user.emailVerified = false;
  await render();
  expect(mockOptions).not.toHaveBeenCalled();
  expect(container.textContent).toContain("auth.organizationSignup.verifyEmail");
  expect(container.textContent).not.toContain("Invited workplace");
});

it("keeps retry and sign-out available after discovery fails", async () => {
  mockOptions.mockRejectedValue(new Error("Offline"));
  await render();
  expect(container.textContent).toContain("auth.organizationSignup.loadError");
  expect(button("organizationSignup.retry")).toBeTruthy();
  await act(async () => button("organizationSignup.signOut").click());
  expect(mockSignOut).toHaveBeenCalledTimes(1);
});

it("renders the application directly when an Organization is already active", async () => {
  mockSession.session.activeOrganizationId = "existing-organization";
  await render();
  expect(container.textContent).toBe("Application");
  expect(mockOptions).not.toHaveBeenCalled();
});
