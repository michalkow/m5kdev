import { renderToStaticMarkup } from "react-dom/server";
import { BillingProductAccessPanel } from "../components/BillingProductAccessPanel";

let mockQuery: { data?: unknown; isPending?: boolean; isError?: boolean };
jest.mock("@m5kdev/frontend/modules/app/hooks/useAppTrpc", () => ({
  useAppTRPC: () => ({
    billing: {
      getAdminProductAccess: { queryOptions: () => ({ queryKey: ["productAccess"] }) },
    },
  }),
}));
jest.mock("@tanstack/react-query", () => ({ useQuery: () => mockQuery }));
jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, values?: { name?: string }) => (values?.name ? `${key}: ${values.name}` : key),
  }),
}));
jest.mock(
  "@heroui/react",
  () => ({
    Button: ({ children }: { children?: import("react").ReactNode }) => (
      <button type="button">{children}</button>
    ),
    Chip: ({ children }: { children?: import("react").ReactNode }) => <span>{children}</span>,
  }),
  { virtual: true }
);

const details = {
  organizationId: "org-1",
  environment: "sandbox",
  access: {
    state: "ready",
    value: {
      source: { kind: "test_plan", planName: "Reports test" },
      bundles: ["reports@1"],
      allowedCapabilities: ["reports.read"],
    },
  },
  subscription: { plan: "Pro", status: "active" },
  experiences: [
    {
      id: "alpha",
      name: "Alpha Reports",
      product: "reports",
      state: "partial",
      reason: "partial_capabilities",
      allowedCapabilities: ["reports.read"],
      missingCapabilities: ["reports.publish"],
    },
  ],
};
function render() {
  return renderToStaticMarkup(<BillingProductAccessPanel organizationId="org-1" />);
}
beforeEach(() => {
  mockQuery = { data: details, isPending: false, isError: false };
});

it("shows effective source, bundles, partial availability and the independent Stripe subscription", () => {
  const html = render();
  for (const text of [
    "Reports test",
    "reports@1",
    "reports.read",
    "reports.publish",
    "Pro · active",
    "Alpha Reports",
    "availability.partial",
    "accessReason.partial_capabilities",
    "environment.sandbox",
  ])
    expect(html).toContain(text);
});
it("distinguishes loading and query failure from a denial", () => {
  mockQuery = { isPending: true };
  expect(render()).toContain('role="status"');
  expect(render()).not.toContain("availability.unavailable");
  mockQuery = { isError: true };
  expect(render()).toContain('role="alert"');
  expect(render()).not.toContain("availability.unavailable");
});
it("explains a missing Test-plan reference without falling back to Stripe access", () => {
  mockQuery = {
    data: {
      ...details,
      access: { state: "error", reason: "unknown_test_plan", testPlanName: "Retired test" },
    },
  };
  expect(render()).toContain("Retired test");
  expect(render()).toContain("repairTestPlan");
  expect(render()).not.toContain("accessSource.subscription");
  expect(render()).toContain("Pro · active");
});
it("withholds the previous Organization's diagnostics after switching", () => {
  mockQuery = { data: { ...details, organizationId: "org-other" } };
  expect(render()).toContain('role="status"');
  expect(render()).not.toContain("Reports test");
});
