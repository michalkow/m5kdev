/** @jest-environment jsdom */

import {
  notificationMarkReadInputSchema,
  notificationSetPreferenceInputSchema,
} from "@m5kdev/commons/modules/notification/notification.schema";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { initTRPC } from "@trpc/server";
import { createTRPCOptionsProxy } from "@trpc/tanstack-react-query";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { z } from "zod";
import { serverEventHandlerContext } from "../../app/components/ServerEventProvider";
import type { ServerEventHandler } from "../../app/server-event";
import { useNotificationInbox } from "../hooks/useNotificationInbox";
import { useNotificationPreferences } from "../hooks/useNotificationPreferences";
import type {
  NotificationInboxItem,
  NotificationSetPreferenceInput,
} from "../hooks/useNotificationTrpc";
import { notificationInboxQueryKey, notificationPreferencesQueryKey } from "../notification.query";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let mockOrganizationId: string | null;
jest.mock("../../auth/hooks/useSession", () => ({
  useSession: () => ({ data: { session: { activeOrganizationId: mockOrganizationId } } }),
}));
jest.mock("../../app/hooks/useAppTrpc", () => ({ useAppTRPC: () => mockProxy }));

function item(id: string, readAt: Date | null = null): NotificationInboxItem {
  const now = new Date("2026-01-01T00:00:00Z");
  return {
    id,
    memberId: id,
    userId: "user",
    kind: "demo.ping",
    title: id,
    body: "Ping",
    data: null,
    visibleInInbox: true,
    webPushedAt: null,
    mobilePushedAt: null,
    emailedAt: null,
    readAt,
    createdAt: now,
    updatedAt: now,
  };
}

function preference(enabled: boolean) {
  return { kind: "demo.ping", channels: [{ channel: "in-app" as const, enabled }] };
}

const list = jest.fn((id: string) => [item(`notice-${id}`)]);
const preferences = jest.fn((_id: string) => [preference(true)]);
const mark = jest.fn(({ id }: { id: string }) => item(id, new Date()));
const save = jest.fn(({ enabled }: NotificationSetPreferenceInput) => preference(enabled));
const t = initTRPC.create();
const scoped = t.procedure.input(z.object({ organizationId: z.string() }));
const router = t.router({
  notification: t.router({
    listMyInbox: scoped.query(({ input }) => list(input.organizationId)),
    getMyPreferences: scoped.query(({ input }) => preferences(input.organizationId)),
    markRead: t.procedure
      .input(notificationMarkReadInputSchema)
      .mutation(({ input }) => mark(input)),
    setMyPreference: t.procedure
      .input(notificationSetPreferenceInputSchema)
      .mutation(({ input }) => save(input)),
  }),
});

let root: Root;
let client: QueryClient;
let mockProxy: ReturnType<typeof createTRPCOptionsProxy<typeof router>>;
let inbox: ReturnType<typeof useNotificationInbox>;
let prefs: ReturnType<typeof useNotificationPreferences>;
const handlers = new Map<string, ServerEventHandler>();

function register({ resource, handler }: { resource: string; handler: ServerEventHandler }) {
  handlers.set(resource, handler);
  return () => handlers.delete(resource);
}

function Probe() {
  inbox = useNotificationInbox();
  prefs = useNotificationPreferences();
  return null;
}

async function flushNotifications() {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(0);
  });
}

async function selectOrganization(id: string | null) {
  mockOrganizationId = id;
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <serverEventHandlerContext.Provider value={register}>
          <Probe />
        </serverEventHandlerContext.Provider>
      </QueryClientProvider>
    );
  });
  await flushNotifications();
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  root = createRoot(document.createElement("div"));
  client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Number.POSITIVE_INFINITY } },
  });
  mockProxy = createTRPCOptionsProxy({ router, ctx: {}, queryClient: client });
});
afterEach(async () => {
  await act(async () => root.unmount());
  client.clear();
  jest.useRealTimers();
});

it("marks the active inbox read and follows server events across Organization switches", async () => {
  await selectOrganization(null);
  expect(list).not.toHaveBeenCalled();
  expect(inbox.notifications).toEqual([]);
  await selectOrganization("org-a");
  expect(inbox.notifications).toEqual([item("notice-org-a")]);
  await selectOrganization("org-b");
  expect(inbox.notifications).toEqual([item("notice-org-b")]);

  const invalidate = jest.spyOn(client, "invalidateQueries");
  const read = item("notice-org-b", new Date("2026-01-01T00:01:00Z"));
  list.mockReturnValueOnce([read]);
  await act(async () => inbox.markRead("notice-org-b"));
  await flushNotifications();
  expect(mark).toHaveBeenCalledWith({ id: "notice-org-b" });
  expect(invalidate).toHaveBeenCalledWith({ queryKey: notificationInboxQueryKey("org-b") });
  expect(inbox.notifications).toEqual([read]);
  expect(client.getQueryData(notificationInboxQueryKey("org-a"))).toEqual([item("notice-org-a")]);

  const emit = (organizationId: string) =>
    handlers.get("notification")?.(
      { resource: "notification", id: "new", change: "created", organizationId },
      client
    );
  await act(async () => emit("org-a"));
  expect(invalidate).toHaveBeenCalledTimes(1);
  list.mockReturnValueOnce([item("new"), read]);
  await act(async () => emit("org-b"));
  await flushNotifications();
  expect(inbox.notifications).toEqual([item("new"), read]);
  expect(list.mock.calls).toEqual([["org-a"], ["org-b"], ["org-b"], ["org-b"]]);
  expect(invalidate).toHaveBeenCalledTimes(2);
  expect(client.getQueryState(notificationInboxQueryKey("org-a"))?.isInvalidated).toBe(false);
});

it("saves a preference and refetches only the active Organization", async () => {
  await selectOrganization(null);
  expect(preferences).not.toHaveBeenCalled();
  await selectOrganization("org-b");
  expect(prefs.preferences).toEqual([preference(true)]);
  await selectOrganization("org-a");
  expect(prefs.preferences).toEqual([preference(true)]);

  const invalidate = jest.spyOn(client, "invalidateQueries");
  preferences.mockReturnValueOnce([preference(false)]);
  const input = { kind: "demo.ping", channel: "in-app", enabled: false } as const;
  await act(async () => prefs.setPreference(input));
  await flushNotifications();
  expect(save).toHaveBeenCalledWith(input);
  expect(invalidate).toHaveBeenCalledTimes(1);
  expect(invalidate).toHaveBeenCalledWith({ queryKey: notificationPreferencesQueryKey("org-a") });
  expect(prefs.preferences).toEqual([preference(false)]);
  await selectOrganization("org-b");
  expect(prefs.preferences).toEqual([preference(true)]);
  expect(preferences.mock.calls).toEqual([["org-b"], ["org-a"], ["org-a"]]);
  expect(client.getQueryData(notificationPreferencesQueryKey("org-a"))).toEqual([
    preference(false),
  ]);
});
