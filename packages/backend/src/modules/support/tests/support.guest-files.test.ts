import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { drizzle } from "drizzle-orm/node-postgres";
import express from "express";
import { createServiceActor } from "../../../base/base.actor";
import { prepareExperienceTables } from "../../../test/experience.fixtures";
import { createTestPool } from "../../../test/postgresql";
import { users } from "../../auth/auth.db";
import { files } from "../../file/file.db";
import { defaultFileGrants } from "../../file/file.grants";
import { LocalFileObjectStore } from "../../file/file.local-store";
import { createMockS3Router } from "../../file/file.mock-s3.router";
import { FileRepository } from "../../file/file.repository";
import { FileService } from "../../file/file.service";
import { taggings, tags } from "../../tag/tag.db";
import * as tables from "../support.db";
import { SupportRepository } from "../support.repository";
import { SupportService } from "../support.service";

it("shares sealed guest uploads only with their Case and supports translated staff replies and feedback", async () => {
  const pool = createTestPool();
  const schema = { users, files, tags, taggings, ...tables };
  const root = await mkdtemp(path.join(tmpdir(), "support-guest-files-"));
  const app = express();
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Expected loopback socket");
  const origin = `http://127.0.0.1:${address.port}`;
  const store = new LocalFileObjectStore({ root, publicBaseUrl: origin, defaultBucket: "local" });
  app.use("/file-s3-mock", createMockS3Router(store));
  try {
    await prepareExperienceTables(pool, schema);
    const orm = drizzle(pool, { schema });
    await orm.insert(users).values([
      { id: "staff", name: "Staff", email: "staff@local.test", role: "admin", emailVerified: true },
      { id: "alice", name: "Alice", email: "alice@local.test", emailVerified: true },
    ]);
    const file = new FileService(
      { file: new FileRepository({ orm, schema }), fileS3: store },
      {},
      defaultFileGrants,
      { buckets: ["local"] }
    );
    const translationInputs: string[] = [];
    const service = new SupportService(
      { support: new SupportRepository({ orm, schema }) },
      { file },
      undefined,
      {
        guest: {
          products: {
            nospoilers: { experienceId: "nospoilers", allowedOrigins: ["https://nospoilers.test"] },
          },
        },
        locales: ["en", "pl"],
        maxFileBytes: 16,
        translation: {
          id: "local-guest-translation",
          languages: ["en", "pl"],
          translate: async ({ text, targetLocale }) => {
            translationInputs.push(text);
            return { text: `${targetLocale}: ${text}` };
          },
        },
      }
    );
    const staff = { actor: createServiceActor({ userId: "staff", userRole: "admin" }) };
    const alice = { actor: createServiceActor({ userId: "alice", userRole: "user" }) };
    const saved = await service.saveSettings(
      {
        expectedVersion: 0,
        csatEnabled: true,
        nativeLocales: ["en"],
        fallbackLocale: "en",
        ai: { enabled: false },
        translation: {
          enabled: true,
          budget: {
            monthlyCalls: 20,
            dailyUserCalls: 10,
            maxInputCharacters: 10000,
            maxOutputCharacters: 10000,
            concurrency: 1,
            attempts: 1,
            timeoutMs: 5000,
          },
        },
      },
      staff
    );
    if (saved.isErr()) throw saved.error;
    const session = await service.createGuestSession(
      { product: "nospoilers", email: "files@local.test", uiLocale: "pl" },
      "files-client"
    );
    const other = await service.createGuestSession(
      { product: "nospoilers", email: "files@local.test", uiLocale: "pl" },
      "files-other"
    );
    if (session.isErr()) throw session.error;
    if (other.isErr()) throw other.error;
    const ctx = { guest: { product: "nospoilers", token: session.value.token } };
    const foreign = { guest: { product: "nospoilers", token: other.value.token } };
    const opened = await service.createCase({ clientId: "files-guest", body: "Pytanie" }, ctx);
    if (opened.isErr()) throw opened.error;
    const upload = await service.initiateAttachment(
      { id: opened.value.id, originalName: "guest.txt", contentType: "text/plain", sizeBytes: 5 },
      ctx
    );
    if (upload.isErr()) throw upload.error;
    expect(
      (
        await fetch(upload.value.url, {
          method: "PUT",
          headers: { "content-type": "text/plain" },
          body: "Hello",
        })
      ).status
    ).toBe(200);
    const sent = await service.sendMessage(
      {
        id: opened.value.id,
        clientId: "guest-file",
        body: "",
        attachmentIds: [upload.value.fileId],
      },
      ctx
    );
    if (sent.isErr()) throw sent.error;
    const history = await service.getCase({ id: opened.value.id }, ctx);
    if (history.isErr()) throw history.error;
    expect(history.value.messages.find((message) => message.id === sent.value.id)).toMatchObject({
      body: "",
      attachmentIds: [upload.value.fileId],
    });
    const empty = await service.sendMessage(
      { id: opened.value.id, clientId: "empty-message", body: "  " },
      ctx
    );
    expect(empty.isErr() && empty.error.code).toBe("BAD_REQUEST");
    const downloadable = await service.downloadAttachment(
      { id: opened.value.id, fileId: upload.value.fileId },
      ctx
    );
    if (downloadable.isErr()) throw downloadable.error;
    expect(await (await fetch(downloadable.value.url)).text()).toBe("Hello");
    const foreignFile = await service.downloadAttachment(
      { id: opened.value.id, fileId: upload.value.fileId },
      foreign
    );
    expect(foreignFile.isErr() && foreignFile.error.code).toBe("FORBIDDEN");
    const userFile = await service.downloadAttachment(
      { id: opened.value.id, fileId: upload.value.fileId },
      alice
    );
    expect(userFile.isErr() && userFile.error.code).toBe("FORBIDDEN");
    const wrongSize = await service.initiateAttachment(
      { id: opened.value.id, originalName: "large.txt", contentType: "text/plain", sizeBytes: 17 },
      ctx
    );
    expect(wrongSize.isErr() && wrongSize.error.code).toBe("BAD_REQUEST");
    const invalid = await service.initiateAttachment(
      { id: opened.value.id, originalName: "wrong.png", contentType: "image/png", sizeBytes: 5 },
      ctx
    );
    if (invalid.isErr()) throw invalid.error;
    await fetch(invalid.value.url, {
      method: "PUT",
      headers: { "content-type": "image/png" },
      body: "Wrong",
    });
    const rejected = await service.sendMessage(
      {
        id: opened.value.id,
        clientId: "invalid-file",
        body: "Invalid",
        attachmentIds: [invalid.value.fileId],
      },
      ctx
    );
    expect(rejected.isErr() && rejected.error.code).toBe("BAD_REQUEST");
    const staffUpload = await service.initiateAttachment(
      { id: opened.value.id, originalName: "staff.txt", contentType: "text/plain", sizeBytes: 5 },
      staff
    );
    if (staffUpload.isErr()) throw staffUpload.error;
    await fetch(staffUpload.value.url, {
      method: "PUT",
      headers: { "content-type": "text/plain" },
      body: "Reply",
    });
    const staffFile = await service.sendMessage(
      {
        id: opened.value.id,
        clientId: "staff-file-only",
        body: "",
        locale: "en",
        attachmentIds: [staffUpload.value.fileId],
      },
      staff
    );
    if (staffFile.isErr()) throw staffFile.error;
    expect(staffFile.value.publishedAt).not.toBeNull();
    const reply = await service.sendMessage(
      { id: opened.value.id, clientId: "staff-translation", body: "Answer", locale: "en" },
      staff
    );
    if (reply.isErr()) throw reply.error;
    expect(reply.value.publishedAt).toBeNull();
    for (let count = 0; count < 4; count++) await service.processWork();
    expect(translationInputs).toContain("Answer");
    expect(translationInputs).not.toContain("");
    const translated = await service.getCase({ id: opened.value.id }, ctx);
    if (translated.isErr()) throw translated.error;
    expect(
      translated.value.messages.find((message) => message.id === reply.value.id)?.publishedBody
    ).toBe("pl: Answer");
    const resolved = await service.updateCase(
      { id: opened.value.id, expectedVersion: translated.value.case.version, status: "resolved" },
      staff
    );
    if (resolved.isErr()) throw resolved.error;
    const rated = await service.rate(
      { id: opened.value.id, cycle: resolved.value.cycle, score: 1 },
      ctx
    );
    if (rated.isErr()) throw rated.error;
    expect(rated.value.score).toBe(1);
    const redacted = await service.redactMessage(
      { id: opened.value.id, messageId: sent.value.id, reason: "Customer requested removal" },
      staff
    );
    if (redacted.isErr()) throw redacted.error;
    const gone = await service.downloadAttachment(
      { id: opened.value.id, fileId: upload.value.fileId },
      ctx
    );
    expect(gone.isErr() && gone.error.code).toBe("NOT_FOUND");
    expect((await fetch(downloadable.value.url)).status).toBe(404);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve()))
    );
    await pool.end();
    await rm(root, { recursive: true, force: true });
  }
});
