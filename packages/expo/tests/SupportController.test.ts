import {
  type SupportAttachment,
  SupportController,
} from "../src/modules/support/support.controller";
import { message, now, record, session, transcript } from "./support.fixtures";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
const controllers: SupportController[] = [];
afterEach(() => {
  for (const value of controllers) value.dispose();
  controllers.length = 0;
  jest.useRealTimers();
});
function fixture(
  options: {
    respond?: (path: string, init: RequestInit) => Promise<unknown> | unknown;
    write?: () => Promise<void>;
    stored?: unknown;
    files?: readonly SupportAttachment[];
  } = {}
) {
  let stored = options.stored;
  const calls: { path: string; init: RequestInit }[] = [];
  const storage = {
    read: jest.fn(async () => stored),
    write: jest.fn(async ({ session: value }) => {
      await options.write?.();
      stored = value;
    }),
    remove: jest.fn(async () => {
      stored = null;
    }),
  };
  const transport = jest.fn(async (url: string, init: RequestInit) => {
    const path = url.replace("https://support.test/api/v1/support/guest/nospoilers", "");
    calls.push({ path, init });
    const custom = await options.respond?.(path, init);
    if (custom instanceof Error) throw custom;
    if (custom && typeof custom === "object" && "errorStatus" in custom)
      return { ok: false, status: Number(custom.errorStatus), json: async () => ({}) };
    const data =
      custom ??
      (path === "/sessions"
        ? session
        : path.startsWith("/cases?")
          ? { items: [], cursor: null }
          : path === "/availability"
            ? {
                version: 1,
                replyExpectation: "Soon",
                calendar: null,
                openNow: null,
                csatEnabled: true,
                languages: ["en"],
              }
            : path === "/cases" || path.endsWith("/human")
              ? record
              : path.endsWith("/messages")
                ? message
                : path.includes("/changes?")
                  ? {
                      case: record,
                      messages: [],
                      cursor: "cursor-two",
                      hasMore: false,
                      changes: [],
                    }
                  : transcript);
    return { ok: true, status: 200, json: async () => data };
  });
  const create = () => {
    const controller = new SupportController({
      apiUrl: "https://support.test",
      product: "nospoilers",
      scope: "coordination-test",
      customer: { email: "same@example.test" },
      storage,
      transport,
      pickAttachments: async () => options.files ?? [],
    });
    controllers.push(controller);
    return controller;
  };
  return { create, calls, storage };
}

function gate<T>() {
  const entered = deferred<void>();
  const result = deferred<T>();
  return {
    entered: entered.promise,
    wait: () => {
      entered.resolve();
      return result.promise;
    },
    release: result.resolve,
  };
}

function waitForState(controller: SupportController, ready: () => boolean) {
  return new Promise<void>((resolve) => {
    const unsubscribe = controller.subscribe(() => {
      if (!ready()) return;
      unsubscribe();
      resolve();
    });
  });
}

test("same-key controllers serialize session creation and reuse its persisted credential", async () => {
  const write = gate<void>();
  const h = fixture({ write: write.wait });
  const first = h.create();
  const second = h.create();
  await Promise.all([first.start(), second.start()]);
  first.setDraft("First");
  second.setDraft("Second");
  const a = first.send();
  const b = second.send();
  await write.entered;
  expect(h.calls.filter((c) => c.path === "/sessions")).toHaveLength(1);
  write.release();
  await Promise.all([a, b]);
  expect(h.storage.write).toHaveBeenCalledTimes(1);
  expect(h.calls.filter((c) => c.path === "/cases")).toHaveLength(2);
});
test("a remount waits for an old pending session write before reading storage", async () => {
  const write = gate<void>();
  const h = fixture({ write: write.wait });
  const first = h.create();
  await first.start();
  first.setDraft("First");
  const a = first.send();
  await write.entered;
  first.dispose();
  const second = h.create();
  const started = second.start();
  expect(h.storage.read).toHaveBeenCalledTimes(2); // initial read + bootstrap read, remount remains queued
  write.release();
  await Promise.all([a, started]);
  expect(h.storage.read).toHaveBeenCalledTimes(3);
  expect(second.snapshot().view).toBe("list");
  second.newConversation();
  second.setDraft("Second");
  await second.send();
  expect(h.calls.filter((c) => c.path === "/sessions")).toHaveLength(1);
  expect(h.storage.write).toHaveBeenCalledTimes(1);
});
test("a custom transport that ignores abort still releases busy at the deadline and retains exact POST", async () => {
  jest.useFakeTimers();
  const request = gate<never>();
  let block = true;
  const h = fixture({
    stored: session,
    respond: (path) => (path === "/cases" && block ? request.wait() : undefined),
  });
  const c = h.create();
  await c.start();
  c.newConversation();
  c.setDraft("Original");
  const sending = c.send();
  await request.entered;
  jest.advanceTimersByTime(20001);
  await sending;
  expect(c.snapshot().busy).toBe(false);
  expect(c.snapshot().hasPendingSend).toBe(true);
  const original = h.calls.find((c) => c.path === "/cases")?.init.body;
  block = false;
  c.setDraft("Edited");
  await c.retry();
  expect(h.calls.filter((c) => c.path === "/cases").map((c) => c.init.body)).toEqual([
    original,
    original,
  ]);
});
test("foreground resumes a case load whose transport ignored background cancellation", async () => {
  const request = gate<never>();
  let block = true;
  const h = fixture({
    stored: session,
    respond: (path) => (path === "/cases/case-one" && block ? request.wait() : undefined),
  });
  const c = h.create();
  await c.start();
  const opening = c.open("case-one");
  await request.entered;
  c.setActive(false);
  await opening;
  block = false;
  const loaded = waitForState(c, () => c.snapshot().transcript !== null);
  c.setActive(true);
  await loaded;
  expect(c.snapshot().transcript?.case.id).toBe("case-one");
});
test("a failed feedback detail keeps the old cursor so retry recovers feedback", async () => {
  let details = 0;
  const resolved = { ...record, status: "resolved" };
  const h = fixture({
    stored: session,
    respond: (path) =>
      path === "/cases/case-one"
        ? ++details === 2
          ? new Error("offline")
          : {
              ...transcript,
              ...(details > 2
                ? { case: resolved, feedback: { ...transcript.feedback, eligible: true } }
                : {}),
            }
        : path.includes("/changes?")
          ? { case: resolved, messages: [], cursor: "resolved-cursor", hasMore: false, changes: [] }
          : undefined,
  });
  const c = h.create();
  await c.start();
  await c.open("case-one");
  await c.retry();
  expect(c.snapshot().error).toBe("request");
  expect(c.snapshot().transcript?.cursor).toBe("cursor-one");
  await c.retry();
  expect(c.snapshot().transcript?.feedback.eligible).toBe(true);
});
test("a late feedback response cannot install a transcript after opening New", async () => {
  const detail = gate<unknown>();
  let details = 0;
  const h = fixture({
    stored: session,
    respond: (path) =>
      path === "/cases/case-one" && ++details === 2
        ? detail.wait()
        : path.includes("/changes?")
          ? {
              case: { ...record, status: "resolved" },
              messages: [],
              cursor: "resolved",
              hasMore: false,
              changes: [],
            }
          : undefined,
  });
  const c = h.create();
  await c.start();
  await c.open("case-one");
  const refreshing = c.retry();
  await detail.entered;
  c.back();
  c.newConversation();
  detail.release({ ...transcript, case: { ...record, status: "resolved" } });
  await refreshing;
  expect(c.snapshot().selectedId).toBe(null);
  expect(c.snapshot().transcript).toBe(null);
});
test.each(["send", "human"] as const)(
  "%s exits older-message mode when installing the latest transcript",
  async (operation) => {
    const h = fixture({
      stored: session,
      respond: (path) =>
        path === "/cases/case-one" ? { ...transcript, hasOlder: true } : undefined,
    });
    const c = h.create();
    await c.start();
    await c.open("case-one");
    await c.older();
    expect(c.snapshot().isHistory).toBe(true);
    c.setDraft("Reply");
    await c[operation]();
    expect(c.snapshot().isHistory).toBe(false);
  }
);

test("definitely expired PUTs renew only the failed reservation and preserve successful files", async () => {
  let reservations = 0;
  let expired = true;
  const h = fixture({
    stored: session,
    files: ["first", "second"].map((name) => ({
      originalName: `${name}.txt`,
      contentType: "text/plain",
      sizeBytes: 3,
      read: async () => new Blob(["log"]),
    })),
    respond: (path) =>
      path.endsWith("/uploads")
        ? { fileId: `file-${++reservations}`, url: `https://files.test/upload-${reservations}` }
        : path === "https://files.test/upload-2" && expired
          ? { errorStatus: 403 }
          : undefined,
  });
  const c = h.create();
  await c.start();
  await c.open("case-one");
  await c.pickFiles();
  await c.send();
  expect(c.snapshot().error).toBe("file");
  expired = false;
  await c.retry();
  expect(reservations).toBe(3);
  expect(h.calls.filter((c) => c.path === "https://files.test/upload-1")).toHaveLength(1);
  expect(h.calls.filter((c) => c.path === "https://files.test/upload-2")).toHaveLength(1);
  expect(h.calls.filter((c) => c.path === "https://files.test/upload-3")).toHaveLength(1);
  const sent = h.calls.find((c) => c.path.endsWith("/messages"));
  expect(JSON.parse(String(sent?.init.body)).attachmentIds).toEqual(["file-1", "file-3"]);
});
test("an attachment reader that ignores abort cannot keep Send busy past its deadline", async () => {
  jest.useFakeTimers();
  const read = gate<Blob>();
  const h = fixture({
    stored: session,
    files: [
      {
        originalName: "log.txt",
        contentType: "text/plain",
        sizeBytes: 3,
        read: read.wait,
      },
    ],
    respond: (path) =>
      path.endsWith("/uploads")
        ? { fileId: "file-one", url: "https://files.test/upload" }
        : undefined,
  });
  const c = h.create();
  await c.start();
  await c.open("case-one");
  await c.pickFiles();
  const sending = c.send();
  await read.entered;
  jest.advanceTimersByTime(20001);
  await sending;
  expect(c.snapshot().busy).toBe(false);
  expect(c.snapshot().error).toBe("file");
});
test("the customer wire contract retains viewing renditions for standalone clients", async () => {
  const renditions = [
    { locale: "pl", text: "Pomoc", provider: "fixture", sourceHash: "hash", createdAt: now },
  ];
  const h = fixture({
    stored: session,
    respond: (path) =>
      path === "/cases/case-one"
        ? { ...transcript, messages: [{ ...message, renditions }] }
        : undefined,
  });
  const c = h.create();
  await c.start();
  await c.open("case-one");
  expect(c.snapshot().transcript?.messages[0].renditions).toEqual(renditions);
});

test("retains accepted human handling when refreshing the transcript fails", async () => {
  let accepted = false;
  const h = fixture({
    stored: session,
    respond: (path) => {
      if (path.endsWith("/human")) {
        accepted = true;
        return record;
      }
      if (path === "/cases/case-one")
        return accepted
          ? { errorStatus: 503 }
          : { ...transcript, case: { ...record, handling: "ai" } };
      return undefined;
    },
  });
  const c = h.create();
  await c.start();
  await c.open("case-one");
  await c.human();
  expect(c.snapshot().error).toBe("request");
  expect(c.snapshot().transcript?.case.handling).toBe("human");
});
