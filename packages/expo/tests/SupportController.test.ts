import {
  type SupportAttachment,
  SupportController,
} from "../src/modules/support/support.controller";

const now = "2026-12-01T10:00:00.000Z";
const record = {
  id: "case-one",
  userId: null,
  guestId: "guest-one",
  requesterName: "Sam",
  requesterEmail: "sam@example.test",
  experienceId: "nospoilers",
  subject: "",
  uiLocale: "en",
  supportLocale: null,
  detectedLocale: null,
  status: "open",
  handling: "human",
  waitingOn: "support",
  version: 1,
  cycle: 1,
  lastSequence: 1,
  unreadCount: 0,
  createdAt: now,
  updatedAt: now,
};
const message = {
  id: "msg-one",
  caseId: "case-one",
  sequence: 1,
  authorKind: "user",
  body: "Inventory help",
  publishedBody: null,
  publishedAt: now,
  redactedAt: null,
  attachmentIds: [],
  citations: [],
  source: "mobile",
  acceptedAt: now,
};
const transcript = {
  case: record,
  messages: [message],
  cursor: "cursor-one",
  hasOlder: false,
  feedback: { eligible: false, cycle: 1, score: null, handledBy: null },
};
const session = { token: "private-token", expiresAt: "2099-12-01T10:00:00.000Z" };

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
const tick = async () => {
  for (let i = 0; i < 30; i++) await Promise.resolve();
};
test("same-key controllers serialize session creation and reuse its persisted credential", async () => {
  const gate = deferred<void>();
  const h = fixture({ write: () => gate.promise });
  const first = h.create();
  const second = h.create();
  await Promise.all([first.start(), second.start()]);
  first.setDraft("First");
  second.setDraft("Second");
  const a = first.send();
  const b = second.send();
  await tick();
  expect(h.calls.filter((c) => c.path === "/sessions")).toHaveLength(1);
  gate.resolve();
  await Promise.all([a, b]);
  expect(h.storage.write).toHaveBeenCalledTimes(1);
  expect(h.calls.filter((c) => c.path === "/cases")).toHaveLength(2);
});
test("a remount waits for an old pending session write before reading storage", async () => {
  const gate = deferred<void>();
  const h = fixture({ write: () => gate.promise });
  const first = h.create();
  await first.start();
  first.setDraft("First");
  const a = first.send();
  await tick();
  first.dispose();
  const second = h.create();
  const started = second.start();
  await tick();
  expect(h.storage.read).toHaveBeenCalledTimes(2); // initial read + bootstrap read, remount remains queued
  gate.resolve();
  await Promise.all([a, started]);
  second.newConversation();
  second.setDraft("Second");
  await second.send();
  expect(h.calls.filter((c) => c.path === "/sessions")).toHaveLength(1);
  expect(h.storage.write).toHaveBeenCalledTimes(1);
});
test("a custom transport that ignores abort still releases busy at the deadline and retains exact POST", async () => {
  jest.useFakeTimers();
  let block = true;
  const h = fixture({
    stored: session,
    respond: (path) => (path === "/cases" && block ? new Promise(() => {}) : undefined),
  });
  const c = h.create();
  await c.start();
  c.newConversation();
  c.setDraft("Original");
  const sending = c.send();
  await tick();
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
  let block = true;
  const h = fixture({
    stored: session,
    respond: (path) => (path === "/cases/case-one" && block ? new Promise(() => {}) : undefined),
  });
  const c = h.create();
  await c.start();
  const opening = c.open("case-one");
  await tick();
  c.setActive(false);
  await opening;
  block = false;
  c.setActive(true);
  await tick();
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
  c.setActive(false);
  c.setActive(true);
  await tick();
  expect(c.snapshot().transcript?.cursor).toBe("cursor-one");
  await c.retry();
  expect(c.snapshot().transcript?.feedback.eligible).toBe(true);
});
test("a late feedback response cannot install a transcript after opening New", async () => {
  const gate = deferred<unknown>();
  let details = 0;
  const h = fixture({
    stored: session,
    respond: (path) =>
      path === "/cases/case-one" && ++details === 2
        ? gate.promise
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
  c.setActive(false);
  c.setActive(true);
  await tick();
  c.back();
  c.newConversation();
  gate.resolve({ ...transcript, case: { ...record, status: "resolved" } });
  await tick();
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
  const h = fixture({
    stored: session,
    files: [
      {
        originalName: "log.txt",
        contentType: "text/plain",
        sizeBytes: 3,
        read: () => new Promise(() => {}),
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
  await tick();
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
