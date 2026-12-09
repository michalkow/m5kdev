import { publicExperienceSchema } from "@m5kdev/commons/modules/app/experience.schema";
import { useQuery } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { AppConfigProvider } from "../../app/components/AppConfigProvider";
import { useAppTRPC } from "../../app/hooks/useAppTrpc";
import { useSession } from "../../auth/hooks/useSession";
import { EntitlementProvider } from "../components/EntitlementProvider";
import { useEntitlement } from "../hooks/useEntitlements";

jest.mock("../../app/hooks/useAppTrpc", () => ({
  useAppTRPC: jest.fn(),
}));

jest.mock("../../auth/hooks/useSession", () => ({
  useSession: jest.fn(),
}));

jest.mock("@tanstack/react-query", () => ({
  ...jest.requireActual("@tanstack/react-query"),
  useQuery: jest.fn(),
}));

const mockedUseAppTRPC = useAppTRPC as unknown as jest.Mock;
const mockedUseSession = useSession as unknown as jest.Mock;
const mockedUseQuery = useQuery as unknown as jest.Mock;
const queryOptions = jest.fn();

function renderProvider(): void {
  renderToStaticMarkup(
    <EntitlementProvider>
      <div>Child</div>
    </EntitlementProvider>
  );
}

describe("EntitlementProvider", () => {
  it("uses the server-selected snapshot with legacy single-Experience configuration", () => {
    mockedUseSession.mockReturnValue({ data: { session: { activeOrganizationId: "org-1" } } });
    mockedUseQuery.mockReturnValue({
      data: {
        organizationId: "org-1",
        experienceId: "default",
        allowed: ["reports.publish"],
        capabilities: {
          "reports.publish": { capability: "reports.publish", allowed: true, reason: "allowed" },
        },
      },
      isPending: false,
      isLoading: false,
      isError: false,
    });
    function Decision() {
      return <output>{String(useEntitlement("reports.publish").allowed)}</output>;
    }
    const markup = renderToStaticMarkup(
      <AppConfigProvider
        config={{
          appName: "Reports",
          appUrl: "https://reports.example.test",
          serverUrl: "https://reports.example.test",
        }}
      >
        <EntitlementProvider>
          <Decision />
        </EntitlementProvider>
      </AppConfigProvider>
    );
    expect(markup).toContain("true");
  });

  it("partitions actual query cache entries by Experience while preserving targeted invalidation", async () => {
    const { QueryClient } =
      jest.requireActual<typeof import("@tanstack/react-query")>("@tanstack/react-query");
    const client = new QueryClient();
    mockedUseSession.mockReturnValue({ data: { session: { activeOrganizationId: "org-1" } } });
    const renderExperience = (id: string) => {
      const experience = publicExperienceSchema.parse({
        id,
        product: id,
        brand: { name: id },
        webOrigin: `https://${id}.example.test`,
        apiOrigin: `https://${id}.example.test`,
      });
      renderToStaticMarkup(
        <AppConfigProvider config={{ experience }}>
          <EntitlementProvider>
            <div />
          </EntitlementProvider>
        </AppConfigProvider>
      );
      return mockedUseQuery.mock.calls.at(-1)?.[0];
    };
    try {
      const radar = renderExperience("radar");
      const horeka = renderExperience("horeka");
      expect(
        await client.fetchQuery({
          ...radar,
          queryFn: async () => "radar",
          staleTime: Number.POSITIVE_INFINITY,
        })
      ).toBe("radar");
      expect(
        await client.fetchQuery({
          ...horeka,
          queryFn: async () => "horeka",
          staleTime: Number.POSITIVE_INFINITY,
        })
      ).toBe("horeka");
      await client.invalidateQueries({ queryKey: ["billing.getEntitlements"] });
      expect(
        client
          .getQueryCache()
          .getAll()
          .map((entry) => entry.state.isInvalidated)
      ).toEqual([true, true]);
    } finally {
      client.clear();
    }
  });

  it("withholds a capability snapshot from another Experience of the same Organization", () => {
    mockedUseSession.mockReturnValue({ data: { session: { activeOrganizationId: "org-1" } } });
    mockedUseQuery.mockReturnValue({
      data: {
        organizationId: "org-1",
        experienceId: "radar",
        allowed: ["reports.publish"],
        capabilities: {
          "reports.publish": { capability: "reports.publish", allowed: true, reason: "allowed" },
        },
      },
      isPending: false,
      isLoading: false,
      isError: false,
    });
    const experience = publicExperienceSchema.parse({
      id: "horeka",
      product: "horeka",
      brand: { name: "Horeka" },
      webOrigin: "https://horeka.example.test",
      apiOrigin: "https://horeka.example.test",
    });
    function Decision() {
      return <output>{String(useEntitlement("reports.publish").allowed)}</output>;
    }
    const markup = renderToStaticMarkup(
      <AppConfigProvider config={{ experience }}>
        <EntitlementProvider>
          <Decision />
        </EntitlementProvider>
      </AppConfigProvider>
    );
    expect(markup).toContain("false");
    expect(markup).not.toContain("true");
  });

  beforeEach(() => {
    queryOptions.mockReset();
    queryOptions.mockReturnValue({ queryKey: ["billing.getEntitlements"] });
    mockedUseAppTRPC.mockReturnValue({
      billing: { getEntitlements: { queryOptions } },
    });
    mockedUseQuery.mockReturnValue({
      data: undefined,
      isPending: true,
      isLoading: true,
      isError: false,
    });
  });

  it("keys the snapshot query by Organization id", () => {
    mockedUseSession.mockReturnValue({
      data: { session: { activeOrganizationId: "org-1" } },
    });
    renderProvider();
    expect(queryOptions).toHaveBeenCalledWith(
      { organizationId: "org-1" },
      expect.objectContaining({ enabled: true })
    );
  });

  it("does not reuse the previous Organization snapshot after a switch", () => {
    mockedUseSession.mockReturnValue({
      data: { session: { activeOrganizationId: "org-1" } },
    });
    renderProvider();
    mockedUseSession.mockReturnValue({
      data: { session: { activeOrganizationId: "org-2" } },
    });
    renderProvider();
    expect(queryOptions.mock.calls.map((call: unknown[]) => call[0])).toEqual([
      { organizationId: "org-1" },
      { organizationId: "org-2" },
    ]);
  });

  it("does not query until an Organization is active", () => {
    mockedUseSession.mockReturnValue({ data: { session: {} } });
    renderProvider();
    expect(queryOptions).toHaveBeenCalledWith(
      undefined,
      expect.objectContaining({ enabled: false })
    );
  });
});
