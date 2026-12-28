import type { BackendTRPCRouter } from "@m5kdev/backend/types";
import {
  experienceIdSchema,
  publicExperienceSchema,
} from "@m5kdev/commons/modules/app/experience.schema";
import type { EntitlementSnapshot } from "@m5kdev/commons/modules/billing/billing.schema";
import { QueryClient, QueryClientProvider, type UseQueryOptions } from "@tanstack/react-query";
import { useContext } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { type AppConfigInput, AppConfigProvider } from "../../app/components/AppConfigProvider";
import type { useAppTRPC } from "../../app/hooks/useAppTrpc";
import { useSession } from "../../auth/hooks/useSession";
import { EntitlementProvider, entitlementProviderContext } from "../components/EntitlementProvider";
import { useEntitlement } from "../hooks/useEntitlements";

type EntitlementOptions = ReturnType<
  typeof useAppTRPC<BackendTRPCRouter>
>["billing"]["getEntitlements"]["queryOptions"];

const mockQueryOptions = jest.fn(
  (
    input: Parameters<EntitlementOptions>[0],
    options: Pick<UseQueryOptions<EntitlementSnapshot>, "enabled" | "placeholderData">
  ): UseQueryOptions<EntitlementSnapshot> => ({
    queryKey: ["billing.getEntitlements", input],
    queryFn: async () => {
      throw new Error("Unexpected fetch during static render");
    },
    ...options,
  })
);
jest.mock("../../app/hooks/useAppTrpc", () => ({
  useAppTRPC: () => ({ billing: { getEntitlements: { queryOptions: mockQueryOptions } } }),
}));
jest.mock("../../auth/hooks/useSession", () => ({ useSession: jest.fn() }));

function selectOrganization(activeOrganizationId?: string) {
  const now = new Date();
  jest.mocked(useSession).mockReturnValue({
    data: {
      session: {
        id: "session",
        userId: "user",
        token: "test",
        activeOrganizationId,
        createdAt: now,
        updatedAt: now,
        expiresAt: new Date("2099-01-01"),
      },
      user: {
        id: "user",
        name: "Sam",
        email: "sam@example.test",
        emailVerified: true,
        createdAt: now,
        updatedAt: now,
      },
    },
    isLoading: false,
    signOut: jest.fn(),
    registerSession: jest.fn(),
  });
}

function snapshot(experienceId: string): EntitlementSnapshot {
  return {
    organizationId: "org-1",
    experienceId: experienceIdSchema.parse(experienceId),
    allowed: ["reports.publish"],
    capabilities: {
      "reports.publish": { capability: "reports.publish", allowed: true, reason: "allowed" },
    },
  };
}

function experienceConfig(id: string) {
  return {
    experience: publicExperienceSchema.parse({
      id,
      product: id,
      brand: { name: id },
      webOrigin: `https://${id}.example.test`,
      apiOrigin: `https://${id}.example.test`,
    }),
  };
}

function Decision() {
  const { snapshot } = useContext(entitlementProviderContext);
  const { allowed } = useEntitlement("reports.publish");
  return (
    <output>
      {snapshot?.organizationId ?? "none"}:{String(allowed)}
    </output>
  );
}

describe("EntitlementProvider", () => {
  let client: QueryClient;

  beforeEach(() => {
    client = new QueryClient();
    mockQueryOptions.mockClear();
    selectOrganization("org-1");
  });
  afterEach(() => client.clear());

  function renderProvider(initialData?: EntitlementSnapshot, config?: AppConfigInput) {
    client.setDefaultOptions({ queries: { initialData } });
    const children = (
      <EntitlementProvider>
        <Decision />
      </EntitlementProvider>
    );
    return renderToStaticMarkup(
      <QueryClientProvider client={client}>
        {config ? <AppConfigProvider config={config}>{children}</AppConfigProvider> : children}
      </QueryClientProvider>
    );
  }

  it("uses the server-selected snapshot with legacy single-Experience configuration", () => {
    expect(
      renderProvider(snapshot("default"), {
        appName: "Reports",
        appUrl: "https://reports.example.test",
        serverUrl: "https://reports.example.test",
      })
    ).toContain("org-1:true");
  });

  it("partitions actual query cache entries by Experience while preserving targeted invalidation", async () => {
    for (const id of ["radar", "horeka"]) {
      expect(renderProvider(snapshot(id), experienceConfig(id))).toContain("org-1:true");
    }
    const entries = client.getQueryCache().getAll();
    expect(entries.map((entry) => entry.state.data)).toEqual([
      snapshot("radar"),
      snapshot("horeka"),
    ]);
    await client.invalidateQueries({ queryKey: ["billing.getEntitlements"] });
    expect(entries.map((entry) => entry.state.isInvalidated)).toEqual([true, true]);
  });

  it("withholds a capability snapshot from another Experience of the same Organization", () => {
    expect(renderProvider(snapshot("radar"), experienceConfig("horeka"))).toContain("none:false");
  });

  it("keys the snapshot query by Organization id", () => {
    renderProvider();
    expect(mockQueryOptions).toHaveBeenCalledWith(
      { organizationId: "org-1" },
      expect.objectContaining({ enabled: true })
    );
  });

  it("withholds a stale Organization snapshot from the provider context after a switch", () => {
    const stale = snapshot("default");
    expect(renderProvider(stale)).toContain("org-1:true");
    selectOrganization("org-2");
    expect(renderProvider(stale)).toContain("none:false");
    expect(mockQueryOptions.mock.calls.map(([input]) => input)).toEqual([
      { organizationId: "org-1" },
      { organizationId: "org-2" },
    ]);
    expect(
      client
        .getQueryCache()
        .getAll()
        .map((entry) => entry.state.data)
    ).toEqual([stale, stale]);
  });

  it("does not query until an Organization is active", () => {
    selectOrganization();
    renderProvider();
    expect(mockQueryOptions).toHaveBeenCalledWith(
      undefined,
      expect.objectContaining({ enabled: false })
    );
  });
});
