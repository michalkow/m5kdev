import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { SupportChat } from "../src/modules/support/components/SupportChat";
import { message, now, record, session, transcript } from "./support.fixtures";

let root: Root;
let element: HTMLDivElement;
beforeEach(() => {
  jest.clearAllMocks();
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  element = document.createElement("div");
  document.body.appendChild(element);
  root = createRoot(element);
});
afterEach(async () => {
  await act(async () => root.unmount());
  element.remove();
  jest.useRealTimers();
});
const button = (text: string): HTMLButtonElement => {
  const found = [...element.querySelectorAll("button")].find((value) => value.textContent === text);
  if (!found) throw new Error(`Missing button ${text}: ${element.textContent}`);
  return found;
};
async function click(text: string): Promise<void> {
  await act(async () => {
    button(text).click();
  });
}
async function type(text: string): Promise<void> {
  await act(async () => {
    const input = element.querySelector("textarea");
    if (!input) throw new Error("Missing composer");
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set?.call(input, text);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
}
function harness(
  options: {
    stored?: unknown;
    respond?: (path: string, init: RequestInit) => unknown | Promise<unknown>;
    save?: () => Promise<void>;
  } = {}
) {
  const calls: { path: string; init: RequestInit }[] = [];
  let stored = options.stored;
  const storage = {
    read: jest.fn(async () => stored),
    write: jest.fn(async ({ session: value }) => {
      await options.save?.();
      stored = value;
    }),
    remove: jest.fn(async () => {
      stored = null;
    }),
  };
  const transport = jest.fn(async (url: string, init: RequestInit = {}) => {
    const path = url.replace("https://support.test/api/v1/support/guest/nospoilers", "");
    calls.push({ path, init });
    const supplied = await options.respond?.(path, init);
    if (supplied && typeof supplied === "object" && "errorStatus" in supplied)
      return { ok: false, status: Number(supplied.errorStatus), json: async () => ({}) };
    const data =
      supplied ??
      (path === "/sessions"
        ? session
        : path.startsWith("/cases?")
          ? { items: [], cursor: null }
          : path === "/availability"
            ? {
                version: 1,
                replyExpectation: "A person replies here",
                calendar: null,
                openNow: null,
                csatEnabled: true,
                languages: ["en"],
              }
            : path === "/cases"
              ? record
              : path === "/cases/case-one"
                ? transcript
                : {});
    return { ok: true, status: 200, json: async () => data };
  });
  const props = {
    apiUrl: "https://support.test",
    product: "nospoilers",
    scope: "local-account-one",
    customer: { email: "sam@example.test", name: "Sam" },
    storage,
    transport,
  };
  return { calls, storage, transport, props };
}

test("starts a private conversation without providers and retains its token before sending", async () => {
  const h = harness();
  await act(async () => root.render(<SupportChat {...h.props} />));
  expect(h.calls).toEqual([]);
  await type("Inventory help");
  await click("Send");
  expect(h.calls.map((value) => value.path)).toEqual([
    "/sessions",
    "/cases",
    "/cases/case-one",
    "/cases?limit=30",
    "/availability",
  ]);
  expect(h.storage.write).toHaveBeenCalledWith(expect.objectContaining({ session }));
  expect(JSON.parse(String(h.calls[1].init.body))).toEqual(
    expect.objectContaining({ body: "Inventory help", source: "mobile" })
  );
  expect(h.calls[1].init.headers).toEqual(
    expect.objectContaining({ Authorization: "Bearer private-token" })
  );
  expect(element.textContent).toContain("Inventory help");
});

test("restores device-local history, replies in that Case and asks for a person", async () => {
  let handling: "ai" | "human" = "ai";
  const h = harness({
    stored: session,
    respond: (path, init): unknown => {
      if (path.endsWith("/human")) {
        handling = "human";
        return { ...record, handling };
      }
      if (path === "/cases/case-one") return { ...transcript, case: { ...record, handling } };
      if (path.endsWith("/messages"))
        return { ...message, id: "msg-two", sequence: 2, body: JSON.parse(String(init.body)).body };
      if (path.startsWith("/cases?"))
        return {
          items: [{ ...record, requesterName: "Sam", preview: "Inventory help" }],
          cursor: null,
        };
      return undefined;
    },
  });
  await act(async () => root.render(<SupportChat {...h.props} />));
  expect(h.calls.map((value) => value.path)).toEqual(["/cases?limit=30", "/availability"]);
  await click("Inventory help");
  await type("More detail");
  await click("Send");
  expect(h.calls.find((value) => value.path.endsWith("/messages"))?.init.headers).toEqual(
    expect.objectContaining({ Authorization: "Bearer private-token" })
  );
  expect(h.calls.some((value) => value.path === "/sessions" || value.path === "/cases")).toBe(
    false
  );
  expect(button("Talk to a person").disabled).toBe(false);
  await click("Talk to a person");
  expect(button("Talk to a person").disabled).toBe(true);
  await click("Talk to a person");
  expect(h.calls.filter((value) => value.path.endsWith("/human"))).toHaveLength(1);
  await click("Conversations");
  expect(element.textContent).toContain("New conversation");
});

test("keeps the original send command on retry even when the draft is edited", async () => {
  let attempts = 0;
  const h = harness({
    respond: (path) => {
      if (path === "/cases" && ++attempts === 1)
        throw new Error("connection lost after acceptance");
    },
  });
  await act(async () => root.render(<SupportChat {...h.props} />));
  await type("Inventory help");
  await click("Send");
  expect(element.textContent).toContain("kept for retry");
  const first = h.calls.find((value) => value.path === "/cases")?.init.body;
  await type("Additional unsent details");
  await click("Retry");
  expect(
    h.calls.filter((value) => value.path === "/cases").map((value) => value.init.body)
  ).toEqual([first, first]);
  expect(element.querySelector("textarea")?.value).toBe("Additional unsent details");
  expect(h.calls.filter((value) => value.path === "/sessions")).toHaveLength(1);
});

test("a failed credential write blocks sending and retries the saved session without bootstrapping twice", async () => {
  let saves = 0;
  const h = harness({
    save: async () => {
      if (++saves === 1) throw new Error("secure storage unavailable");
    },
  });
  await act(async () => root.render(<SupportChat {...h.props} />));
  await type("Inventory help");
  await click("Send");
  expect(h.calls.map((value) => value.path)).toEqual(["/sessions"]);
  expect(element.textContent).toContain("Could not save chat access");
  await click("Retry");
  expect(h.calls.filter((value) => value.path === "/sessions")).toHaveLength(1);
  expect(h.calls.filter((value) => value.path === "/cases")).toHaveLength(1);
});

test("expired access waits for an explicit new history instead of restoring by email", async () => {
  const h = harness({ stored: { ...session, expiresAt: "2000-01-01T00:00:00.000Z" } });
  await act(async () => root.render(<SupportChat {...h.props} />));
  expect(h.calls).toEqual([]);
  expect(button("Send").disabled).toBe(true);
  await click("Start a new history");
  expect(h.storage.remove).toHaveBeenCalledTimes(1);
  expect(h.calls).toEqual([]);
  await type("Inventory help");
  await click("Send");
  expect(h.calls.filter((value) => value.path === "/sessions")).toHaveLength(1);
});

test("a revoked token does not silently bootstrap a new guest", async () => {
  const h = harness({ stored: session, respond: () => ({ errorStatus: 401 }) });
  await act(async () => root.render(<SupportChat {...h.props} />));
  expect(element.textContent).toContain("Start a new history");
  expect(h.calls.map((value) => value.path)).toEqual(["/cases?limit=30"]);
  expect(button("Start a new history").disabled).toBe(false);
});

test("switching local accounts hides drafts/history and discards late responses", async () => {
  let finish: (value: unknown) => void = () => {};
  const h = harness({
    stored: session,
    respond: (path) =>
      path.startsWith("/cases?")
        ? new Promise((resolve) => {
            finish = resolve;
          })
        : undefined,
  });
  h.storage.read.mockResolvedValueOnce(session).mockResolvedValueOnce(null);
  await act(async () => root.render(<SupportChat {...h.props} />));
  await act(async () => root.render(<SupportChat {...h.props} scope="local-account-two" />));
  await type("Private second account draft");
  await act(async () => {
    finish({
      items: [{ ...record, requesterName: "Sam", preview: "Private first account history" }],
      cursor: null,
    });
  });
  expect(element.textContent).not.toContain("Private first account history");
  expect(element.querySelector("textarea")?.value).toBe("Private second account draft");
  expect(h.calls.map((value) => value.path)).toEqual(["/cases?limit=30"]);
  expect(h.calls[0].init.signal?.aborted).toBe(true);
});

test("polling is serial and stops on inactivity and unmount", async () => {
  jest.useFakeTimers();
  let hold = false;
  let finish: (value: unknown) => void = () => {};
  const h = harness({
    stored: session,
    respond: (path) =>
      hold && path.startsWith("/cases?")
        ? new Promise((resolve) => {
            finish = resolve;
          })
        : undefined,
  });
  await act(async () => root.render(<SupportChat {...h.props} />));
  hold = true;
  await act(async () => {
    jest.advanceTimersByTime(5000);
  });
  expect(h.calls.filter((value) => value.path.startsWith("/cases?"))).toHaveLength(2);
  await act(async () => {
    jest.advanceTimersByTime(10000);
  });
  expect(h.calls.filter((value) => value.path.startsWith("/cases?"))).toHaveLength(2);
  await act(async () => root.render(<SupportChat {...h.props} active={false} />));
  expect(h.calls[h.calls.length - 1].init.signal?.aborted).toBe(true);
  await act(async () => {
    finish({ items: [], cursor: null });
    jest.advanceTimersByTime(10000);
  });
  expect(h.calls.filter((value) => value.path.startsWith("/cases?"))).toHaveLength(2);
  hold = false;
  await act(async () => root.render(<SupportChat {...h.props} active />));
  expect(h.calls.filter((value) => value.path.startsWith("/cases?"))).toHaveLength(3);
  await act(async () => root.unmount());
  const count = h.calls.length;
  await act(async () => jest.advanceTimersByTime(15000));
  expect(h.calls).toHaveLength(count);
});

test("recovers published replies and redactions through changes and acknowledges only visible replies", async () => {
  jest.useFakeTimers();
  const reply = {
    ...message,
    id: "reply-one",
    sequence: 2,
    authorKind: "admin",
    body: "Choose your warehouse",
  };
  const h = harness({
    stored: session,
    respond: (path) =>
      path.startsWith("/cases?")
        ? { items: [{ ...record, requesterName: "Sam", preview: "Inventory help" }], cursor: null }
        : path.includes("/changes?")
          ? {
              case: { ...record, lastSequence: 2, unreadCount: 1 },
              messages: path.includes("cursor=cursor-two")
                ? [{ ...reply, redactedAt: now, body: "" }]
                : [reply],
              changes: [],
              hasMore: false,
              cursor: path.includes("cursor=cursor-two") ? "cursor-three" : "cursor-two",
            }
          : path.endsWith("/read")
            ? { sequence: 2 }
            : undefined,
  });
  await act(async () => root.render(<SupportChat {...h.props} />));
  await click("Inventory help");
  await act(async () => jest.advanceTimersByTime(5000));
  expect(element.textContent).toContain("Choose your warehouse");
  expect(h.calls.filter((value) => value.path.endsWith("/read"))).toHaveLength(0);
  const { showMessages } = await import("./native");
  await act(async () => showMessages(["reply-one"]));
  expect(
    JSON.parse(String(h.calls.find((value) => value.path.endsWith("/read"))?.init.body))
  ).toEqual({ throughSequence: 2, messageIds: ["reply-one"] });
  await act(async () => showMessages(["reply-one"]));
  expect(h.calls.filter((value) => value.path.endsWith("/read"))).toHaveLength(1);
  await act(async () => jest.advanceTimersByTime(5000));
  expect(element.textContent).not.toContain("Choose your warehouse");
  expect(element.textContent).toContain("Message removed");
});

test("opens safe guide links and originals, shows tombstones, and rates a resolved exchange", async () => {
  const { Linking } = await import("./native");
  const answer = {
    ...message,
    id: "answer",
    authorKind: "ai",
    body: "Original wording",
    publishedBody:
      "Use **Inventory Control**. [Counting guide](https://help.test/nospoilers/counting/)",
    citations: ["https://help.test/nospoilers/counting/", "javascript:alert(1)"],
  };
  const removed = {
    ...message,
    id: "removed",
    body: "Never display removed text",
    redactedAt: now,
  };
  const h = harness({
    stored: session,
    respond: (path) =>
      path.startsWith("/cases?")
        ? { items: [{ ...record, requesterName: "Sam", preview: "Inventory help" }], cursor: null }
        : path === "/cases/case-one"
          ? {
              ...transcript,
              case: { ...record, status: "resolved" },
              messages: [answer, removed],
              feedback: { eligible: true, cycle: 1, score: null, handledBy: "ai" },
            }
          : path.endsWith("/feedback")
            ? { cycle: 1, score: 1 }
            : undefined,
  });
  await act(async () => root.render(<SupportChat {...h.props} />));
  await click("Inventory help");
  expect(element.textContent).not.toContain("Never display removed text");
  expect(element.textContent).toContain("Message removed");
  const guides = () =>
    [...element.querySelectorAll("button")].filter((value) => value.textContent === "Read guide");
  expect(guides()).toHaveLength(0);
  await click("Counting guide");
  expect(Linking.openURL).toHaveBeenCalledWith("https://help.test/nospoilers/counting/");
  await click("Show original");
  expect(element.textContent).toContain("Original wording");
  expect(guides()).toHaveLength(1);
  await click("Read guide");
  expect(Linking.openURL).toHaveBeenCalledTimes(2);
  expect(Linking.openURL).toHaveBeenLastCalledWith("https://help.test/nospoilers/counting/");
  await click("Show translation");
  expect(guides()).toHaveLength(0);
  await act(async () => {
    element.querySelector<HTMLButtonElement>('[aria-label="Happy"]')?.click();
  });
  expect(
    JSON.parse(String(h.calls.find((value) => value.path.endsWith("/feedback"))?.init.body))
  ).toEqual({ cycle: 1, score: 1 });
});

test("uploads a selected file before an idempotent reply and opens an authorized download", async () => {
  const { Linking } = await import("./native");
  const picked = {
    originalName: "screenshot.png",
    contentType: "image/png",
    sizeBytes: 3,
    read: async () => new Blob(["png"], { type: "image/png" }),
  };
  const h = harness({
    stored: session,
    respond: (path) =>
      path.startsWith("/cases?")
        ? { items: [{ ...record, requesterName: "Sam", preview: "Inventory help" }], cursor: null }
        : path.endsWith("/uploads")
          ? { fileId: "file-one", url: "https://files.test/upload-one" }
          : path.endsWith("/messages")
            ? { ...message, attachmentIds: ["file-one"] }
            : path === "/cases/case-one"
              ? { ...transcript, messages: [{ ...message, attachmentIds: ["file-one"] }] }
              : path.endsWith("/download")
                ? { url: "https://files.test/download-one", expiresAt: session.expiresAt }
                : undefined,
  });
  const transport = jest.fn(async (url, init) =>
    url === "https://files.test/upload-one"
      ? { ok: true, status: 200, json: async () => ({}) }
      : h.transport(url, init)
  );
  await act(async () =>
    root.render(
      <SupportChat {...h.props} transport={transport} pickAttachments={async () => [picked]} />
    )
  );
  await click("Inventory help");
  await click("Attach files");
  expect(element.textContent).toContain("screenshot.png");
  await click("Send");
  const put = transport.mock.calls.find(([url]) => url === "https://files.test/upload-one");
  expect(put?.[1]).toEqual(expect.objectContaining({ method: "PUT", body: expect.any(Blob) }));
  expect(put?.[1].headers).toEqual({ "Content-Type": "image/png" });
  expect(
    JSON.parse(String(h.calls.find((value) => value.path.endsWith("/messages"))?.init.body))
  ).toEqual(expect.objectContaining({ attachmentIds: ["file-one"], body: "" }));
  await click("Open attachment");
  expect(Linking.openURL).toHaveBeenCalledWith("https://files.test/download-one");
});

test("refresh failure after acceptance never sends the message again or erases a later draft", async () => {
  let listReads = 0;
  const h = harness({
    stored: session,
    respond: (path) => {
      if (path.startsWith("/cases?")) {
        if (++listReads === 2) throw new Error("refresh failed");
        return {
          items: [{ ...record, requesterName: "Sam", preview: "Inventory help" }],
          cursor: null,
        };
      }
      if (path.endsWith("/messages")) return { ...message, id: "msg-two", body: "A reply" };
      return undefined;
    },
  });
  await act(async () => root.render(<SupportChat {...h.props} />));
  await click("Inventory help");
  await type("A reply");
  await click("Send");
  expect(element.textContent).toContain("kept for retry");
  await type("Later unsent draft");
  await click("Retry");
  expect(h.calls.filter((value) => value.path.endsWith("/messages"))).toHaveLength(1);
  expect(element.querySelector("textarea")?.value).toBe("Later unsent draft");
});

test("a rejected message can be corrected with a fresh command", async () => {
  let attempts = 0;
  const h = harness({
    respond: (path) => (path === "/cases" && ++attempts === 1 ? { errorStatus: 400 } : undefined),
  });
  await act(async () => root.render(<SupportChat {...h.props} />));
  await type("Rejected text");
  await click("Send");
  await type("Inventory help");
  await click("Send");
  const commands = h.calls
    .filter((value) => value.path === "/cases")
    .map((value) => JSON.parse(String(value.init.body)));
  expect(commands.map((value) => value.body)).toEqual(["Rejected text", "Inventory help"]);
  expect(commands[0].clientId).not.toBe(commands[1].clientId);
});

test("retries a failed file upload without reserving or sending duplicate files", async () => {
  let puts = 0;
  const h = harness({
    stored: session,
    respond: (path) =>
      path.startsWith("/cases?")
        ? { items: [{ ...record, requesterName: "Sam", preview: "Inventory help" }], cursor: null }
        : path.endsWith("/uploads")
          ? { fileId: "file-one", url: "https://files.test/upload-one" }
          : path.endsWith("/messages")
            ? { ...message, attachmentIds: ["file-one"] }
            : undefined,
  });
  const transport = jest.fn(async (url, init) => {
    if (url !== "https://files.test/upload-one") return h.transport(url, init);
    if (++puts === 1) throw new Error("upload connection lost");
    return { ok: true, status: 200, json: async () => ({}) };
  });
  await act(async () =>
    root.render(
      <SupportChat
        {...h.props}
        transport={transport}
        pickAttachments={async () => [
          {
            originalName: "photo.png",
            contentType: "image/png",
            sizeBytes: 3,
            read: async () => new Blob(["png"]),
          },
        ]}
      />
    )
  );
  await click("Inventory help");
  await click("Attach files");
  await click("Send");
  expect(h.calls.filter((value) => value.path.endsWith("/messages"))).toHaveLength(0);
  await click("Retry");
  expect(puts).toBe(2);
  expect(h.calls.filter((value) => value.path.endsWith("/uploads"))).toHaveLength(1);
  expect(h.calls.filter((value) => value.path.endsWith("/messages"))).toHaveLength(1);
});

test("a failed upload can be removed before sending the preserved question", async () => {
  const h = harness({
    stored: session,
    respond: (path) =>
      path.startsWith("/cases?")
        ? { items: [{ ...record, requesterName: "Sam", preview: "Inventory help" }], cursor: null }
        : path.endsWith("/uploads")
          ? { fileId: "expired-file", url: "https://files.test/expired" }
          : path.endsWith("/messages")
            ? { ...message, body: "Keep my question" }
            : undefined,
  });
  const transport = jest.fn(async (url, init) =>
    url === "https://files.test/expired"
      ? { ok: false, status: 403, json: async () => ({}) }
      : h.transport(url, init)
  );
  await act(async () =>
    root.render(
      <SupportChat
        {...h.props}
        transport={transport}
        pickAttachments={async () => [
          {
            originalName: "expired.png",
            contentType: "image/png",
            sizeBytes: 3,
            read: async () => new Blob(["png"]),
          },
        ]}
      />
    )
  );
  await click("Inventory help");
  await type("Keep my question");
  await click("Attach files");
  await click("Send");
  expect(h.calls.filter((value) => value.path.endsWith("/messages"))).toHaveLength(0);
  expect(button("Remove file").disabled).toBe(false);
  await click("Remove file");
  expect(element.textContent).not.toContain("expired.png");
  expect(element.textContent).not.toContain("Retry");
  await click("Send");
  const replies = h.calls.filter((value) => value.path.endsWith("/messages"));
  expect(replies).toHaveLength(1);
  expect(JSON.parse(String(replies[0].init.body))).toMatchObject({
    body: "Keep my question",
    attachmentIds: [],
  });
  expect(transport.mock.calls.filter(([url]) => url === "https://files.test/expired")).toHaveLength(
    1
  );
});

test("loads older pages without mixing them with latest replies and updates old redactions", async () => {
  jest.useFakeTimers();
  const latest = { ...message, sequence: 10, id: "latest", body: "Latest question" };
  const old = { ...message, sequence: 1, id: "old", body: "Older question" };
  const h = harness({
    stored: session,
    respond: (path) =>
      path.startsWith("/cases?")
        ? { items: [{ ...record, requesterName: "Sam", preview: "Inventory help" }], cursor: null }
        : path === "/cases/case-one"
          ? { ...transcript, messages: [latest], hasOlder: true }
          : path.includes("beforeSequence=10")
            ? { ...transcript, messages: [old] }
            : path.includes("/changes?")
              ? {
                  case: record,
                  messages: [
                    { ...old, redactedAt: now, body: "" },
                    { ...latest, id: "new", sequence: 11, body: "Unrelated latest reply" },
                  ],
                  changes: [],
                  hasMore: false,
                  cursor: "cursor-new",
                }
              : undefined,
  });
  await act(async () => root.render(<SupportChat {...h.props} />));
  await click("Inventory help");
  await click("Older messages");
  expect(element.textContent).toContain("Older question");
  expect(element.textContent).not.toContain("Latest question");
  await act(async () => jest.advanceTimersByTime(5000));
  expect(element.textContent).toContain("Message removed");
  expect(element.textContent).not.toContain("Unrelated latest reply");
  await click("Latest messages");
  expect(element.textContent).toContain("Latest question");
});

test("backgrounding the app stops network work and foregrounding catches up", async () => {
  jest.useFakeTimers();
  const { AppState } = await import("./native");
  const h = harness({ stored: session });
  await act(async () => root.render(<SupportChat {...h.props} />));
  const callback = AppState.addEventListener.mock.calls.at(-1)?.[1];
  const count = h.calls.length;
  await act(async () => {
    AppState.currentState = "background";
    callback?.("background");
  });
  await act(async () => jest.advanceTimersByTime(15000));
  expect(h.calls).toHaveLength(count);
  await act(async () => {
    AppState.currentState = "active";
    callback?.("active");
  });
  expect(h.calls.filter((value) => value.path.startsWith("/cases?"))).toHaveLength(2);
});

test("more conversations remain selectable after a poll refresh", async () => {
  jest.useFakeTimers();
  const h = harness({
    stored: session,
    respond: (path) =>
      path.includes("cursor=older-cases")
        ? {
            items: [
              { ...record, id: "older-case", requesterName: "Sam", preview: "An older issue" },
            ],
            cursor: null,
          }
        : path.startsWith("/cases?")
          ? {
              items: [{ ...record, requesterName: "Sam", preview: "Inventory help" }],
              cursor: "older-cases",
            }
          : path === "/cases/older-case"
            ? {
                ...transcript,
                case: { ...record, id: "older-case" },
                messages: [{ ...message, caseId: "older-case", body: "Older issue details" }],
              }
            : undefined,
  });
  await act(async () => root.render(<SupportChat {...h.props} />));
  await click("More conversations");
  await act(async () => jest.advanceTimersByTime(5000));
  await click("An older issue");
  expect(element.textContent).toContain("Older issue details");
});

test("storage keys fit native secure storage and distinguish local account scopes", async () => {
  const h = harness();
  await act(async () => root.render(<SupportChat {...h.props} />));
  await type("Inventory help");
  await click("Send");
  const key = h.storage.write.mock.calls[0][0].key;
  expect(key).toMatch(/^[A-Za-z0-9._-]+$/);
  h.storage.read.mockResolvedValueOnce(null);
  await act(async () => root.render(<SupportChat {...h.props} scope="local-account-two" />));
  const second = h.storage.read.mock.calls.at(-1)?.[0];
  expect(second).toMatch(/^[A-Za-z0-9._-]+$/);
  expect(second).not.toBe(key);
});

test("revocation during a reply preserves its unsent draft through explicit new history", async () => {
  const h = harness({
    stored: session,
    respond: (path) =>
      path.startsWith("/cases?")
        ? { items: [{ ...record, requesterName: "Sam", preview: "Inventory help" }], cursor: null }
        : path.endsWith("/messages")
          ? { errorStatus: 401 }
          : undefined,
  });
  await act(async () => root.render(<SupportChat {...h.props} />));
  await click("Inventory help");
  await type("Keep this unsent question");
  await click("Send");
  expect(element.querySelector("textarea")?.value).toBe("Keep this unsent question");
  await click("Start a new history");
  expect(element.querySelector("textarea")?.value).toBe("Keep this unsent question");
  expect(h.calls.filter((value) => value.path === "/sessions")).toHaveLength(0);
});

test("an unreadable credential store cannot overwrite existing history by silently bootstrapping", async () => {
  const h = harness();
  h.storage.read.mockRejectedValueOnce(new Error("device storage unavailable"));
  await act(async () => root.render(<SupportChat {...h.props} />));
  expect(button("Send").disabled).toBe(true);
  expect(h.calls).toEqual([]);
  await click("Retry");
  expect(button("Send").disabled).toBe(false);
  await type("Inventory help");
  await click("Send");
  expect(h.calls.filter((value) => value.path === "/sessions")).toHaveLength(1);
});

test("the built public component export starts support without application providers", async () => {
  const { SupportChat: PublishedSupportChat } = await import(
    "@m5kdev/expo/modules/support/components/SupportChat"
  );
  const h = harness();
  await act(async () => root.render(<PublishedSupportChat {...h.props} />));
  await type("Inventory help");
  await click("Send");
  expect(h.calls.map((value) => value.path)).toEqual([
    "/sessions",
    "/cases",
    "/cases/case-one",
    "/cases?limit=30",
    "/availability",
  ]);
  expect(element.textContent).toContain("Inventory help");
});

test("explicit new history discards receipts left by an expired read and acknowledges new visible replies", async () => {
  const oldRecord = { ...record, lastSequence: 3 };
  const oldAcknowledged = {
    ...message,
    id: "old-acknowledged",
    sequence: 2,
    authorKind: "admin",
    body: "Earlier reply",
  };
  const oldPending = {
    ...oldAcknowledged,
    id: "old-pending",
    sequence: 3,
    body: "Reply at expiry",
  };
  const newRecord = { ...record, id: "case-new", guestId: "guest-new", lastSequence: 2 };
  const newReply = {
    ...message,
    id: "new-reply",
    caseId: "case-new",
    sequence: 2,
    authorKind: "admin",
    body: "New support reply",
  };
  let fresh = false;
  const h = harness({
    stored: session,
    respond: (path, init) => {
      if (path === "/sessions") {
        fresh = true;
        return { ...session, token: "fresh-private-token" };
      }
      if (path.startsWith("/cases?"))
        return {
          items: [
            {
              ...(fresh ? newRecord : oldRecord),
              requesterName: "Sam",
              preview: fresh ? "New question" : "Earlier question",
            },
          ],
          cursor: null,
        };
      if (path === "/cases/case-one")
        return { ...transcript, case: oldRecord, messages: [message, oldAcknowledged, oldPending] };
      if (path === "/cases") return newRecord;
      if (path === "/cases/case-new")
        return {
          ...transcript,
          case: newRecord,
          messages: [
            { ...message, id: "new-question", caseId: "case-new", body: "New question" },
            newReply,
          ],
          cursor: "new-cursor",
        };
      if (path.endsWith("/read")) {
        const ids = JSON.parse(String(init.body)).messageIds;
        if (path === "/cases/case-one/read" && ids.includes("old-pending"))
          return { errorStatus: 401 };
        if (path === "/cases/case-new/read" && ids.some((id: string) => id.startsWith("old-")))
          return { errorStatus: 400 };
        return { sequence: fresh ? 2 : 3 };
      }
      return undefined;
    },
  });
  await act(async () => root.render(<SupportChat {...h.props} />));
  await click("Earlier question");
  const { showMessages } = await import("./native");
  await act(async () => showMessages(["old-acknowledged"]));
  await act(async () => showMessages(["old-pending"]));
  expect(element.querySelector('[role="alert"]')?.textContent).toContain("Chat access has expired");
  expect(element.textContent).toContain("Start a new history");
  expect(h.calls.filter((call) => call.path.endsWith("/read"))).toHaveLength(2);
  await click("Start a new history");
  expect(element.querySelector('[role="alert"]')).toBeNull();
  await type("New question");
  await click("Send");
  expect(element.textContent).toContain("New support reply");
  expect(
    h.calls
      .filter((call) => call.path === "/cases/case-new/read")
      .map((call) => JSON.parse(String(call.init.body)).messageIds)
  ).toEqual([]);
  await act(async () => showMessages(["new-reply"]));
  const reads = h.calls.filter((call) => call.path === "/cases/case-new/read");
  expect(reads).toHaveLength(1);
  expect(JSON.parse(String(reads[0].init.body))).toEqual({
    throughSequence: 2,
    messageIds: ["new-reply"],
  });
  expect(reads[0].init.headers).toEqual(
    expect.objectContaining({ Authorization: "Bearer fresh-private-token" })
  );
  expect(element.querySelector('[role="alert"]')).toBeNull();
});

test("keeps a bare URL citation tappable and synchronizes AppState after subscribing", async () => {
  const { AppState } = await import("./native");
  AppState.currentState = "background";
  AppState.addEventListener.mockImplementationOnce(() => {
    AppState.currentState = "active";
    return { remove: jest.fn() };
  });
  const openUrl = jest.fn(async () => {});
  const h = harness({
    stored: session,
    respond: (path) =>
      path.startsWith("/cases?")
        ? { items: [{ ...record, requesterName: "Sam", preview: "Citation" }], cursor: null }
        : path === "/cases/case-one"
          ? {
              ...transcript,
              messages: [
                {
                  ...message,
                  authorKind: "ai",
                  body: "See https://guides.test/help",
                  citations: ["https://guides.test/help"],
                },
              ],
            }
          : undefined,
  });
  await act(async () => root.render(<SupportChat {...h.props} openUrl={openUrl} />));
  await click("Citation");
  await click("Read guide");
  expect(openUrl).toHaveBeenCalledWith("https://guides.test/help");
});

test("keeps human requests disabled for restored human Cases", async () => {
  const h = harness({
    stored: session,
    respond: (path) =>
      path.startsWith("/cases?")
        ? { items: [{ ...record, preview: "Inventory help" }], cursor: null }
        : undefined,
  });
  await act(async () => root.render(<SupportChat {...h.props} />));
  await click("Inventory help");
  expect(h.calls.map(({ path }) => path)).toEqual([
    "/cases?limit=30",
    "/availability",
    "/cases/case-one",
  ]);
  expect(button("Talk to a person").disabled).toBe(true);
});

test("keeps human requests disabled for newly created human Cases", async () => {
  const h = harness();
  await act(async () => root.render(<SupportChat {...h.props} />));
  await type("Inventory help");
  await click("Send");
  expect(button("Talk to a person").disabled).toBe(true);
});
