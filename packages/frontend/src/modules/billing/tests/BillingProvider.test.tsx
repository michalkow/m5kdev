import { useQuery } from "@tanstack/react-query";
import { useContext } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { useSession } from "../../auth/hooks/useSession";
import { BillingProvider, billingProviderContext } from "../components/BillingProvider";

jest.mock("../../app/hooks/useAppTrpc", () => ({
  useAppTRPC: () => ({
    billing: {
      getOrganizationAccess: {
        queryOptions: (input: unknown, options: unknown) => ({
          queryKey: ["access", input],
          ...(options as object),
        }),
      },
      getActiveSubscription: {
        queryOptions: (input: unknown, options: unknown) => ({
          queryKey: ["subscription", input],
          ...(options as object),
        }),
      },
    },
  }),
}));
jest.mock("../../auth/hooks/useSession", () => ({ useSession: jest.fn() }));
jest.mock("../../auth/hooks/useUserOrganizations", () => ({
  useUserOrganizations: () => ({ data: [], isPending: false, isError: false }),
}));
jest.mock("@tanstack/react-query", () => ({ useQuery: jest.fn() }));
const query = jest.mocked(useQuery);
const session = jest.mocked(useSession);

function Child() {
  const { data } = useContext(billingProviderContext);
  return <div>{data ? `Stripe: ${data.plan}` : "Test application"}</div>;
}
function render() {
  return renderToStaticMarkup(
    <BillingProvider
      loader={<div>Loading</div>}
      errorPage={<div>Access error</div>}
      planPage={<div>Choose a plan</div>}
    >
      <Child />
    </BillingProvider>
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  session.mockReturnValue({ data: { session: { activeOrganizationId: "org-1" } } } as never);
  query.mockImplementation(
    (options) =>
      ({
        data:
          options.queryKey?.[0] === "access"
            ? {
                organizationId: "org-1",
                hasAccess: true,
                source: { kind: "test_plan", planName: "TypeOrb test" },
              }
            : null,
        isPending: false,
        isError: false,
      }) as never
  );
});

it("opens Test-plan access without fabricating a Stripe subscription", () => {
  expect(render()).toContain("Test application");
  expect(render()).not.toContain("Choose a plan");
});

it("retains the actual paid subscription context for normal access", () => {
  query.mockImplementation(
    (options) =>
      ({
        data:
          options.queryKey?.[0] === "access"
            ? {
                organizationId: "org-1",
                hasAccess: true,
                source: { kind: "subscription", planName: "Pro" },
              }
            : { referenceId: "org-1", plan: "Pro", ownerMustAddPaymentMethod: false },
        isPending: false,
        isError: false,
      }) as never
  );
  expect(render()).toContain("Stripe: Pro");
});

it("distinguishes an evaluation error from missing access", () => {
  query.mockReturnValue({ data: undefined, isPending: false, isError: true } as never);
  expect(render()).toContain("Access error");
  expect(render()).not.toContain("Choose a plan");
});

it("does not reuse another Organization's Test-plan access", () => {
  session.mockReturnValue({ data: { session: { activeOrganizationId: "org-2" } } } as never);
  expect(render()).toContain("Loading");
  expect(render()).not.toContain("Test application");
});

it("shows the normal paywall after Test-plan removal with no subscription", () => {
  query.mockImplementation(
    (options) =>
      ({
        data:
          options.queryKey?.[0] === "access"
            ? {
                organizationId: "org-1",
                hasAccess: false,
                source: { kind: "none" },
              }
            : null,
        isPending: false,
        isError: false,
      }) as never
  );
  expect(render()).toContain("Choose a plan");
});

it("keeps the explicit app-wide chrome override", () => {
  query.mockReturnValue({ data: undefined, isPending: true, isError: false } as never);
  expect(
    renderToStaticMarkup(
      <BillingProvider skipPlanCheck planPage={<div>Choose</div>}>
        <Child />
      </BillingProvider>
    )
  ).toContain("Test application");
});
