import { createHash } from "node:crypto";
import { supportClientTranscriptSchema } from "@m5kdev/commons/modules/support/support-client.schema";
import { drizzle } from "drizzle-orm/node-postgres";
import { createBackendApp } from "../../../app";
import { createServiceActor } from "../../../base/base.actor";
import { prepareExperienceTables } from "../../../test/experience.fixtures";
import { createTestPool } from "../../../test/postgresql";
import { users } from "../../auth/auth.db";
import { taggings, tags } from "../../tag/tag.db";
import * as tables from "../support.db";
import { createSupportGuestRouter } from "../support.guest-router";
import { SupportRepository } from "../support.repository";
import { SupportService } from "../support.service";

const pool = createTestPool();
const schema = { users, tags, taggings, ...tables };
const orm = drizzle(pool, { schema });
const repository = new SupportRepository({ orm, schema });
const support = new SupportService({ support: repository }, {}, undefined, {
  guest: {
    products: {
      nospoilers: { experienceId: "nospoilers", allowedOrigins: ["https://nospoilers.test"] },
      another: { experienceId: "another", allowedOrigins: ["https://another.test"] },
      sibling: { experienceId: "nospoilers", allowedOrigins: ["https://sibling.test"] },
    },
  },
});
const staff = { actor: createServiceActor({ userId: "staff", userRole: "admin" }) };
beforeAll(async () => {
  await prepareExperienceTables(pool, schema);
  await orm.insert(users).values({
    id: "staff",
    name: "Staff",
    email: "staff@local.test",
    emailVerified: true,
    role: "admin",
  });
});
afterAll(() => pool.end());

it("retains private guest history without linking matching emails or creating a User", async () => {
  const session = await support.createGuestSession(
    { product: "nospoilers", email: "customer@local.test", name: "Customer" },
    "local-client"
  );
  if (session.isErr()) throw session.error;
  const ctx = { guest: { product: "nospoilers", token: session.value.token } };
  const opened = await support.createCase({ clientId: "guest-first", body: "Inventory help" }, ctx);
  if (opened.isErr()) throw opened.error;
  expect(opened.value.userId).toBeNull();
  expect(opened.value.experienceId).toBe("nospoilers");
  expect(opened.value.guestProduct).toBe("nospoilers");
  const sameEmail = await support.createGuestSession(
    { product: "nospoilers", email: "customer@local.test" },
    "local-client"
  );
  if (sameEmail.isErr()) throw sameEmail.error;
  const foreign = { guest: { product: "nospoilers", token: sameEmail.value.token } };
  const denied = await support.getCase({ id: opened.value.id }, foreign);
  expect(denied.isErr() && denied.error.code).toBe("FORBIDDEN");
  const empty = await support.listCases({}, foreign);
  if (empty.isErr()) throw empty.error;
  expect(empty.value.items).toEqual([]);
  const reply = await support.sendMessage(
    { id: opened.value.id, clientId: "staff-public", body: "Welcome" },
    staff
  );
  if (reply.isErr()) throw reply.error;
  const note = await support.sendMessage(
    {
      id: opened.value.id,
      clientId: "staff-note",
      body: "Secret staff note",
      visibility: "internal",
    },
    staff
  );
  expect(note.isOk()).toBe(true);
  const resumed = await support.getCase({ id: opened.value.id }, ctx);
  if (resumed.isErr()) throw resumed.error;
  expect(resumed.value.messages.map((message) => message.body)).toEqual([
    "Inventory help",
    "Welcome",
  ]);
  expect(resumed.value.case.unreadCount).toBe(1);
  const desk = await support.listCases({}, staff);
  if (desk.isErr()) throw desk.error;
  expect(desk.value.items.map((item) => item.requesterName)).toContain("Customer");
});

it("deduplicates guest commands, synchronizes replies and read state, and reopens resolved cases", async () => {
  const session = await support.createGuestSession(
    { product: "nospoilers", email: "retry@local.test" },
    "retry-client"
  );
  if (session.isErr()) throw session.error;
  const ctx = { guest: { product: "nospoilers", token: session.value.token } };
  const command = { clientId: "guest-retry", body: "Question" };
  const first = await support.createCase(command, ctx);
  if (first.isErr()) throw first.error;
  const again = await support.createCase(command, ctx);
  if (again.isErr()) throw again.error;
  expect(again.value.id).toBe(first.value.id);
  const conflict = await support.createCase({ ...command, body: "Changed" }, ctx);
  expect(conflict.isErr() && conflict.error.code).toBe("CONFLICT");
  const initial = await support.sync({ id: first.value.id }, ctx);
  if (initial.isErr()) throw initial.error;
  const reply = await support.sendMessage(
    { id: first.value.id, clientId: "retry-staff", body: "Answer" },
    staff
  );
  if (reply.isErr()) throw reply.error;
  const tail = await support.sync({ id: first.value.id, cursor: initial.value.cursor }, ctx);
  if (tail.isErr()) throw tail.error;
  expect(tail.value.messages.map((message) => message.body)).toEqual(["Answer"]);
  await support.markRead(
    { id: first.value.id, throughSequence: reply.value.sequence, messageIds: [reply.value.id] },
    ctx
  );
  const unread = await support.getUnreadCount({}, ctx);
  if (unread.isErr()) throw unread.error;
  expect(unread.value.count).toBe(0);
  const taken = await support.requestHuman({ id: first.value.id }, ctx);
  if (taken.isErr()) throw taken.error;
  expect(taken.value.handling).toBe("human");

  const resolved = await support.updateCase(
    { id: first.value.id, expectedVersion: taken.value.version, status: "resolved" },
    staff
  );
  if (resolved.isErr()) throw resolved.error;
  const guestReply = { id: first.value.id, clientId: "guest-follow-up", body: "Still need help" };
  const sent = await support.sendMessage(guestReply, ctx);
  if (sent.isErr()) throw sent.error;
  const repeated = await support.sendMessage(guestReply, ctx);
  if (repeated.isErr()) throw repeated.error;
  expect(repeated.value.id).toBe(sent.value.id);
  const history = await support.getCase({ id: first.value.id }, ctx);
  if (history.isErr()) throw history.error;
  expect(history.value.case.status).toBe("open");
  expect(history.value.case.cycle).toBe(2);
});

it("exposes a product-bound customer JSON API and rejects absent credentials, wrong origins and staff commands", async () => {
  const built = createBackendApp({
    db: { client: pool },
    app: { urls: { web: "https://horeca.test" } },
    cors: (defaults) => (request, callback) =>
      callback(
        null,
        request.url?.startsWith("/api/v1/support/guest/")
          ? { ...defaults, origin: false, preflightContinue: true }
          : defaults
      ),
  });
  const app = built.express.app;
  app.use(
    "/api/v1/support/guest/:product",
    createSupportGuestRouter(support, {
      products: {
        nospoilers: { experienceId: "nospoilers", allowedOrigins: ["https://nospoilers.test"] },
        another: { experienceId: "another", allowedOrigins: ["https://another.test"] },
      },
    })
  );
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Expected loopback socket");
  const origin = `http://127.0.0.1:${address.port}/api/v1/support/guest`;
  try {
    const request = (
      product: string,
      path: string,
      token?: string,
      body?: unknown
    ): Promise<Response> =>
      fetch(`${origin}/${product}${path}`, {
        method: body === undefined ? "GET" : "POST",
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          "Content-Type": "application/json",
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    expect(
      (await request("constructor", "/sessions", undefined, { email: "unknown@local.test" })).status
    ).toBe(404);
    const bootstrap = await request("nospoilers", "/sessions", undefined, {
      email: "http@local.test",
      name: "HTTP Customer",
    });
    expect(bootstrap.status).toBe(200);
    expect(bootstrap.headers.get("cache-control")).toBe("private, no-store");
    const session = await bootstrap.json();
    const opened = await request("nospoilers", "/cases", session.token, {
      clientId: "http-guest",
      body: "Help",
      uiLocale: "pl",
    });
    expect(opened.status).toBe(200);
    const current = await opened.json();
    expect(current.uiLocale).toBe("pl");
    expect((await request("nospoilers", "/cases?active=true", session.token)).status).toBe(200);
    expect((await request("nospoilers", "/cases?active=false", session.token)).status).toBe(200);
    expect((await request("nospoilers", "/cases?active=bogus", session.token)).status).toBe(400);
    const anotherContract = await (await request("another", "/openapi.json")).json();
    expect(anotherContract.servers[0].variables.product.default).toBe("another");
    expect(
      anotherContract.paths["/cases/{id}/messages"].post.requestBody.content["application/json"]
        .schema.required
    ).not.toContain("attachmentIds");
    const read = await request("nospoilers", `/cases/${current.id}`, session.token);
    const transcript = supportClientTranscriptSchema.parse(await read.json());
    expect(transcript.messages.map((message) => message.body)).toEqual(["Help"]);
    expect((await request("nospoilers", `/cases/${current.id}`)).status).toBe(401);
    expect((await request("another", `/cases/${current.id}`, session.token)).status).toBe(401);
    expect(
      (
        await request("nospoilers", "/cases", session.token, {
          clientId: "spoof",
          body: "Help",
          userId: "staff",
        })
      ).status
    ).toBe(400);
    expect(
      (
        await request("nospoilers", `/cases/${current.id}/messages`, session.token, {
          clientId: "internal",
          body: "Secret",
          visibility: "internal",
        })
      ).status
    ).toBe(400);
    expect(
      (
        await request("nospoilers", `/cases/${current.id}/state`, session.token, {
          status: "resolved",
        })
      ).status
    ).toBe(404);
    const foreignOrigin = await fetch(`${origin}/nospoilers/cases`, {
      headers: { Origin: "https://evil.test", Authorization: `Bearer ${session.token}` },
    });
    expect(foreignOrigin.status).toBe(403);
    const preflight = await fetch(`${origin}/nospoilers/cases`, {
      method: "OPTIONS",
      headers: {
        Origin: "https://nospoilers.test",
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "Content-Type, Authorization",
      },
    });
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get("access-control-allow-origin")).toBe("https://nospoilers.test");
    expect(preflight.headers.get("access-control-allow-credentials")).toBeNull();
    const authPreflight = await fetch(
      `${origin.replace("/api/v1/support/guest", "")}/api/auth/sign-in/email`,
      {
        method: "OPTIONS",
        headers: { Origin: "https://horeca.test", "Access-Control-Request-Method": "POST" },
      }
    );
    expect(authPreflight.status).toBe(204);
    expect(authPreflight.headers.get("access-control-allow-origin")).toBe("https://horeca.test");
    expect(authPreflight.headers.get("access-control-allow-credentials")).toBe("true");
    const externalAuthPreflight = await fetch(
      `${origin.replace("/api/v1/support/guest", "")}/api/auth/sign-in/email`,
      {
        method: "OPTIONS",
        headers: { Origin: "https://nospoilers.test", "Access-Control-Request-Method": "POST" },
      }
    );
    expect(externalAuthPreflight.headers.get("access-control-allow-origin")).toBeNull();
    const browserSend = await fetch(`${origin}/nospoilers/cases`, {
      method: "POST",
      headers: {
        Origin: "https://nospoilers.test",
        Authorization: `Bearer ${session.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ clientId: "browser-guest", body: "Browser help" }),
    });
    expect(browserSend.status).toBe(200);
    expect(browserSend.headers.get("access-control-allow-origin")).toBe("https://nospoilers.test");
    const contract = await (await request("nospoilers", "/openapi.json")).json();
    expect(Object.keys(contract.paths)).toContain("/cases/{id}/changes");
    expect(Object.keys(contract.paths)).not.toContain("/settings");
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve()))
    );
  }
});

it("expires guest credentials and bounds session intake without email-based recovery", async () => {
  const clock = jest.spyOn(Date, "now").mockReturnValue(Date.now() - 31 * 86400000);
  const expired = await support.createGuestSession(
    { product: "nospoilers", email: "expired@local.test" },
    "expired-client"
  );
  clock.mockRestore();
  if (expired.isErr()) throw expired.error;
  const denied = await support.listCases(
    {},
    { guest: { product: "nospoilers", token: expired.value.token } }
  );
  expect(denied.isErr() && denied.error.code).toBe("UNAUTHORIZED");
  const bounded = new SupportService(
    { support: new SupportRepository({ orm, schema }) },
    {},
    undefined,
    {
      guest: {
        products: {
          nospoilers: { experienceId: "nospoilers", allowedOrigins: ["https://nospoilers.test"] },
        },
        maxSessionsPerClientHour: 1,
      },
    }
  );
  const accepted = await bounded.createGuestSession(
    { product: "nospoilers", email: "bounded@local.test" },
    "bounded-client"
  );
  expect(accepted.isOk()).toBe(true);
  const throttled = await bounded.createGuestSession(
    { product: "nospoilers", email: "different@local.test" },
    "bounded-client"
  );
  expect(throttled.isErr() && throttled.error.code).toBe("TOO_MANY_REQUESTS");
});

it("answers guests exclusively from their product guides and preserves human takeover", async () => {
  let takeoverDuringAnswer: (() => Promise<void>) | undefined;
  const service = new SupportService(
    { support: new SupportRepository({ orm, schema }) },
    {},
    undefined,
    {
      guest: {
        products: {
          nospoilers: { experienceId: "nospoilers", allowedOrigins: ["https://nospoilers.test"] },
          empty: { experienceId: "empty", allowedOrigins: ["https://empty.test"] },
        },
      },
      documentation: { applicationVersion: "guest-v1", allowedOrigins: ["https://help.local"] },
      assistant: {
        id: "local-guest",
        answer: async ({ documentation }) => {
          const matches = await documentation.search("inventory");
          expect(matches.map((match) => match.url)).toEqual([
            "https://help.local/nospoilers/inventory",
          ]);
          const guide = await documentation.read(matches[0].documentId);
          if (!guide) throw new Error("Expected product guide");
          if (takeoverDuringAnswer) await takeoverDuringAnswer();
          return { supported: true, text: guide.text, citations: [guide.url] };
        },
      },
    }
  );
  const settings = await service.getSettings({}, staff);
  if (settings.isErr()) throw settings.error;
  const saved = await service.saveSettings(
    {
      ...settings.value,
      expectedVersion: settings.value.version,
      nativeLocales: ["en"],
      fallbackLocale: "en",
      translation: { enabled: false },
      ai: {
        enabled: true,
        budget: {
          monthlyCalls: 10,
          dailyUserCalls: 2,
          maxInputCharacters: 20000,
          maxOutputCharacters: 20000,
          concurrency: 1,
          attempts: 1,
          timeoutMs: 5000,
        },
      },
    },
    staff
  );
  if (saved.isErr()) throw saved.error;
  const entries = [
    {
      id: "ns-inventory",
      experience: "nospoilers",
      url: "https://help.local/nospoilers/inventory",
      text: "Open Inventory in No Spoilers.",
    },
    {
      id: "profit-cost",
      experience: "default",
      url: "https://help.local/profit/cost",
      text: "Open Costs in Profit Meter.",
    },
  ].map((entry) => ({
    ...entry,
    title: "Inventory guide",
    locale: "en",
    sha256: createHash("sha256").update(entry.text).digest("hex"),
  }));
  const staged = await service.stageDocumentation(
    {
      manifest: {
        schemaVersion: 1,
        version: "guest-v1",
        applicationVersion: "guest-v1",
        generatedAt: new Date().toISOString(),
        entries,
      },
    },
    staff
  );
  if (staged.isErr()) throw staged.error;
  await service.processDocumentation();
  const session = await service.createGuestSession(
    { product: "nospoilers", email: "ai@local.test" },
    "ai-client"
  );
  if (session.isErr()) throw session.error;
  const ctx = { guest: { product: "nospoilers", token: session.value.token } };
  const opened = await service.createCase(
    { clientId: "guest-ai", body: "How do I count inventory?" },
    ctx
  );
  if (opened.isErr()) throw opened.error;
  await service.processWork();
  const view = await service.getCase({ id: opened.value.id }, ctx);
  if (view.isErr()) throw view.error;
  expect(view.value.messages[1].citations).toEqual(["https://help.local/nospoilers/inventory"]);
  expect(view.value.messages[1].body).toContain("Open Inventory in No Spoilers.");
  const taken = await service.requestHuman({ id: opened.value.id }, ctx);
  if (taken.isErr()) throw taken.error;
  expect(taken.value.handling).toBe("human");
  expect(taken.value.waitingOn).toBe("support");
  const confirmed = (await service.getCase({ id: opened.value.id }, ctx))._unsafeUnwrap();
  expect(confirmed.messages.filter((message) => message.authorKind === "system")).toEqual([
    expect.objectContaining({
      body: "A member of our team will contact you here as soon as possible.",
    }),
  ]);
  (await service.requestHuman({ id: opened.value.id }, ctx))._unsafeUnwrap();
  expect(
    (await service.getCase({ id: opened.value.id }, ctx))._unsafeUnwrap().messages
  ).toHaveLength(3);
  const followUp = (
    await service.sendMessage(
      { id: opened.value.id, clientId: "guest-after-takeover", body: "Another question" },
      ctx
    )
  )._unsafeUnwrap();
  (await service.processWork())._unsafeUnwrap();
  const after = await service.getCase({ id: opened.value.id }, ctx);
  if (after.isErr()) throw after.error;
  expect(after.value.messages.at(-1)).toMatchObject({
    id: followUp.id,
    authorKind: "user",
    body: "Another question",
  });
  expect(after.value.messages.filter((message) => message.authorKind === "ai")).toHaveLength(1);
  const raced = await service.createCase(
    { clientId: "guest-takeover-race", body: "Inventory again" },
    ctx
  );
  if (raced.isErr()) throw raced.error;
  let takeovers = 0;
  takeoverDuringAnswer = async () => {
    (await service.requestHuman({ id: raced.value.id }, ctx))._unsafeUnwrap();
    takeovers++;
  };
  (await service.processWork())._unsafeUnwrap();
  expect(takeovers).toBe(1);
  const suppressed = await service.getCase({ id: raced.value.id }, ctx);
  if (suppressed.isErr()) throw suppressed.error;
  expect(suppressed.value.case.handling).toBe("human");
  expect(suppressed.value.messages.filter((message) => message.authorKind === "ai")).toEqual([]);
  expect(suppressed.value.messages.filter((message) => message.authorKind === "system")).toEqual([
    expect.objectContaining({
      body: "A member of our team will contact you here as soon as possible.",
    }),
  ]);
  const noDocsSession = await service.createGuestSession(
    { product: "empty", email: "empty@local.test" },
    "empty-client"
  );
  if (noDocsSession.isErr()) throw noDocsSession.error;
  const noDocsCtx = { guest: { product: "empty", token: noDocsSession.value.token } };
  const noDocs = await service.createCase(
    { clientId: "guest-no-docs", body: "Inventory" },
    noDocsCtx
  );
  if (noDocs.isErr()) throw noDocs.error;
  await service.processWork();
  const handedOff = await service.getCase({ id: noDocs.value.id }, noDocsCtx);
  if (handedOff.isErr()) throw handedOff.error;
  expect(handedOff.value.case.handling).toBe("human");
  expect(handedOff.value.messages.filter((message) => message.authorKind === "ai")).toEqual([]);
  expect(handedOff.value.messages.some((message) => message.authorKind === "system")).toBe(true);
});

it("enforces a shared per-token request window while allowing normal guest access", async () => {
  const session = await support.createGuestSession(
    { product: "nospoilers", email: "rate-limit@local.test" },
    "rate-client"
  );
  if (session.isErr()) throw session.error;
  const ctx = { guest: { product: "nospoilers", token: session.value.token } };
  for (let count = 0; count < 120; count++) {
    const result = await support.listCases({}, ctx);
    if (result.isErr()) throw result.error;
    expect(result.value.items).toEqual([]);
  }
  const limited = await support.listCases({}, ctx);
  expect(limited.isErr() && limited.error.code).toBe("TOO_MANY_REQUESTS");
});

it("distinguishes Guest product keys that share an Experience in details, desk filters and mutations", async () => {
  const session = await support.createGuestSession(
    { product: "sibling", email: "sibling@local.test" },
    "sibling-client"
  );
  if (session.isErr()) throw session.error;
  const ctx = { guest: { product: "sibling", token: session.value.token } };
  const opened = await support.createCase(
    { clientId: "sibling-case", body: "Help", uiLocale: "pl" },
    ctx
  );
  if (opened.isErr()) throw opened.error;
  expect(opened.value.experienceId).toBe("nospoilers");
  expect(opened.value.guestProduct).toBe("sibling");
  const details = await support.getCase({ id: opened.value.id }, staff);
  if (details.isErr()) throw details.error;
  expect(details.value.case.guestProduct).toBe("sibling");
  const listed = await support.listCases({ product: "sibling" }, staff);
  if (listed.isErr()) throw listed.error;
  expect(listed.value.items.map((row) => row.id)).toEqual([opened.value.id]);
  expect(listed.value.items[0].guestProduct).toBe("sibling");
  const updated = await support.setLanguage({ id: opened.value.id, locale: "en" }, staff);
  if (updated.isErr()) throw updated.error;
  expect(updated.value.guestProduct).toBe("sibling");
});

it("usage reservations and lifecycle invalidation finish without reversing Case/work locks", async () => {
  const opened = await support.createCase(
    { clientId: "lock-reservation", body: "Question" },
    staff
  );
  if (opened.isErr()) throw opened.error;
  const [work] = await orm
    .insert(tables.supportWork)
    .values({
      caseId: opened.value.id,
      userId: "staff",
      purpose: "answer",
      locale: "en",
      sourceHash: "synthetic",
      epoch: 1,
      state: "running",
    })
    .returning();
  let caseLocked = () => {};
  let workLocked = () => {};
  const caseReady = new Promise<void>((resolve) => {
    caseLocked = resolve;
  });
  const workReady = new Promise<void>((resolve) => {
    workLocked = resolve;
  });
  const reservation = repository.transaction(async (tx) => {
    await repository.lockCase(opened.value.id, tx);
    caseLocked();
    await workReady;
    await repository.reserveUsage(
      {
        workId: work.id,
        userId: work.userId,
        guestId: work.guestId,
        kind: "ai",
        provider: "synthetic",
        inputCharacters: 1,
      },
      tx
    );
  });
  await caseReady;
  const invalidation = repository.transaction(async (tx) => {
    await repository.invalidateWork("staff", tx);
    workLocked();
    await repository.lockCase(opened.value.id, tx);
  });
  const results = await Promise.all([reservation, invalidation]);
  for (const result of results) if (result.isErr()) throw result.error;
});
it("User creates retain the advisory lock namespace used by the previous deployed version", async () => {
  const client = await pool.connect();
  let pending: ReturnType<typeof support.createCase>;
  try {
    await client.query("begin");
    await client.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", [
      "staff:create:rolling-create",
    ]);
    pending = support.createCase({ clientId: "rolling-create", body: "Question" }, staff);
    // This transaction holds only the legacy create key. Observe a real waiter on it.
    const deadline = Date.now() + 3000;
    let blocked = false;
    do {
      const result = await client.query(`
        select 1 from pg_locks
        where locktype = 'advisory' and not granted
          and pg_backend_pid() = any(pg_blocking_pids(pid))
      `);
      blocked = result.rows.length > 0;
      if (!blocked) await new Promise((resolve) => setTimeout(resolve, 10));
    } while (!blocked && Date.now() < deadline);
    expect(blocked).toBe(true);
  } finally {
    await client.query("rollback");
    client.release();
  }
  const created = await pending;
  if (created.isErr()) throw created.error;
});
