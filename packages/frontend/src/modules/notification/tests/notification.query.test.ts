import { QueryClient, type QueryFunctionContext } from "@tanstack/react-query";
import { initTRPC } from "@trpc/server";
import { createTRPCOptionsProxy } from "@trpc/tanstack-react-query";
import { z } from "zod";
import {
  createNotificationInboxQuery,
  createNotificationPreferencesQuery,
  handleNotificationInboxServerEvent,
  invalidateNotificationInbox,
  invalidateNotificationPreferences,
  notificationInboxQueryKey,
  notificationPreferencesQueryKey,
  shouldInvalidateNotificationInbox,
} from "../notification.query";

describe("notification query keys", () => {
  it("scopes inbox and preferences to the active Organization", () => {
    expect(notificationInboxQueryKey("org-a")).toEqual(["notification", "inbox", "org-a"]);
    expect(notificationInboxQueryKey("org-b")).toEqual(["notification", "inbox", "org-b"]);
    expect(notificationInboxQueryKey("org-a")).not.toEqual(notificationInboxQueryKey("org-b"));
    expect(notificationPreferencesQueryKey("org-a")).not.toEqual(
      notificationPreferencesQueryKey("org-b")
    );
  });

  it("passes cancellation to the original query function", async () => {
    const queryClient = new QueryClient();
    const aborted = jest.fn();
    const options = createNotificationInboxQuery({
      organizationId: "org-a",
      listOptions: {
        queryKey: ["inbox"],
        queryFn: ({ signal }: QueryFunctionContext) =>
          new Promise<void>((resolve) => {
            signal.addEventListener("abort", () => {
              aborted();
              resolve();
            });
          }),
      },
    });
    const pending = queryClient.fetchQuery(options);
    await queryClient.cancelQueries({ queryKey: options.queryKey });
    await expect(pending).rejects.toThrow();
    expect(aborted).toHaveBeenCalledTimes(1);
    queryClient.clear();
  });

  it.each([
    ["listMyInbox", createNotificationInboxQuery, invalidateNotificationInbox],
    ["getMyPreferences", createNotificationPreferencesQuery, invalidateNotificationPreferences],
  ] as const)(
    "executes %s through tRPC and invalidates only the active cache",
    async (name, build, invalidate) => {
      const queryClient = new QueryClient();
      const t = initTRPC.create();
      const procedure = t.procedure.input(z.object({ organizationId: z.string() }).optional());
      const router = t.router({
        notification: t.router({
          listMyInbox: procedure.query(({ input }) => `listMyInbox:${input?.organizationId}`),
          getMyPreferences: procedure.query(
            ({ input }) => `getMyPreferences:${input?.organizationId}`
          ),
        }),
      });
      const trpc = createTRPCOptionsProxy({ router, ctx: {}, queryClient });
      const { queryOptions } = trpc.notification[name];
      const a = build({ organizationId: "org-a", queryOptions });
      const b = build({ organizationId: "org-b", queryOptions });
      expect(build({ organizationId: null, queryOptions }).enabled).toBe(false);
      await queryClient.fetchQuery(a);
      await queryClient.fetchQuery(b);
      expect(queryClient.getQueryData(a.queryKey)).toBe(`${name}:org-a`);
      expect(queryClient.getQueryData(b.queryKey)).toBe(`${name}:org-b`);
      invalidate(queryClient, "org-a");
      expect(queryClient.getQueryState(a.queryKey)?.isInvalidated).toBe(true);
      expect(queryClient.getQueryState(b.queryKey)?.isInvalidated).toBe(false);
      queryClient.clear();
    }
  );
});

describe("handleNotificationInboxServerEvent", () => {
  it("invalidates inbox for a matching organizationId and ignores a foreign one", () => {
    const queryClient = new QueryClient();
    const invalidate = jest.spyOn(queryClient, "invalidateQueries");

    handleNotificationInboxServerEvent({
      queryClient,
      activeOrganizationId: "org-a",
      event: {
        resource: "notification",
        id: "n-1",
        change: "created",
        organizationId: "org-a",
      },
    });
    handleNotificationInboxServerEvent({
      queryClient,
      activeOrganizationId: "org-a",
      event: {
        resource: "notification",
        id: "n-2",
        change: "created",
        organizationId: "org-b",
      },
    });

    expect(invalidate).toHaveBeenCalledTimes(1);
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: notificationInboxQueryKey("org-a"),
    });
  });

  it("does not invalidate when there is no active Organization", () => {
    const queryClient = new QueryClient();
    const invalidate = jest.spyOn(queryClient, "invalidateQueries");

    handleNotificationInboxServerEvent({
      queryClient,
      activeOrganizationId: null,
      event: {
        resource: "notification",
        id: "n-1",
        change: "created",
        organizationId: "org-a",
      },
    });

    expect(invalidate).not.toHaveBeenCalled();
    expect(
      shouldInvalidateNotificationInbox({
        activeOrganizationId: null,
        event: {
          resource: "notification",
          id: "n-1",
          change: "created",
          organizationId: "org-a",
        },
      })
    ).toBe(false);
  });
});
