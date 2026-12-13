import { supportUploadSchema } from "@m5kdev/commons/modules/support/support.schema";
import {
  type SupportClientAvailability,
  type SupportClientList,
  type SupportClientTranscript,
  type SupportGuestSession,
  supportClientAvailabilitySchema,
  supportClientCaseSchema,
  supportClientListSchema,
  supportClientMessageSchema,
  supportClientSyncSchema,
  supportClientTranscriptSchema,
  supportGuestSessionSchema,
} from "@m5kdev/commons/modules/support/support-client.schema";
import { z } from "zod";
import {
  requestSupport,
  SupportCancelledError,
  SupportRequestError,
  type SupportTransport,
  supportDownloadResponseSchema,
  supportLink,
  supportReadResponseSchema,
  supportUploadResponseSchema,
} from "./support.client";

export type SupportSessionStorage = {
  read(key: string): Promise<unknown>;
  write(input: { readonly key: string; readonly session: SupportGuestSession }): Promise<void>;
  remove(key: string): Promise<void>;
  /** Optional cross-runtime lock (for example browser Web Locks). */
  exclusive?<T>(key: string, action: () => Promise<T>): Promise<T>;
};
export type SupportCustomer = {
  readonly email: string;
  readonly name?: string;
  readonly externalId?: string;
};
export type SupportOptions = {
  readonly apiUrl: string;
  readonly product: string;
  readonly scope: string;
  readonly customer: SupportCustomer;
  readonly storage: SupportSessionStorage;
  readonly transport?: SupportTransport;
  readonly locale?: string;
  readonly source?: string;
  readonly active?: boolean;
  readonly pickAttachments?: () => Promise<readonly SupportAttachment[]>;
  readonly openUrl?: (url: string) => Promise<unknown>;
};
// Only in-flight operations live here. Credentials remain in the host storage adapter.
const sessionOperations = new Map<string, Promise<unknown>>();
async function sessionOperation<T>(
  storage: SupportSessionStorage,
  key: string,
  action: () => Promise<T>
): Promise<T> {
  const previous = sessionOperations.get(key) ?? Promise.resolve();
  const next = previous
    .catch(() => {})
    .then(() => (storage.exclusive ? storage.exclusive(key, action) : action()));
  sessionOperations.set(key, next);
  try {
    return await next;
  } finally {
    if (sessionOperations.get(key) === next) sessionOperations.delete(key);
  }
}
async function withDeadline<T>(
  controller: AbortController,
  action: (signal: AbortSignal) => Promise<T>
): Promise<T> {
  let timedOut = false;
  let onAbort = (): void => {};
  const cancelled = new Promise<never>((_, reject) => {
    onAbort = () =>
      reject(timedOut ? new Error("Support request timed out") : new SupportCancelledError());
    controller.signal.addEventListener("abort", onAbort, { once: true });
  });
  const timeout = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, 20000);
  try {
    return await Promise.race([action(controller.signal), cancelled]);
  } finally {
    clearTimeout(timeout);
    controller.signal.removeEventListener("abort", onAbort);
  }
}
class SupportStorageError extends Error {}
class SupportFileError extends Error {
  constructor(readonly invalid = false) {
    super("Support attachment failed");
  }
}
export type SupportAttachment = Readonly<Omit<z.infer<typeof supportUploadSchema>, "id">> & {
  read(signal: AbortSignal): Promise<Blob>;
};
type PendingFile = {
  readonly id: string;
  readonly file: SupportAttachment;
  readonly reservation?: z.infer<typeof supportUploadResponseSchema>;
  readonly uploaded: boolean;
};

type SupportFailure =
  | "request"
  | "storage"
  | "expired"
  | "rateLimited"
  | "file"
  | "invalidFile"
  | "rejected";
export type SupportViewState = {
  readonly phase: "loading" | "ready" | "expired" | "storageError";
  readonly busy: boolean;
  readonly hasPendingSend: boolean;
  readonly files: Readonly<Record<string, readonly PendingFile[]>>;
  readonly view: "list" | "new" | "case";
  readonly error: SupportFailure | null;
  readonly cases: SupportClientList["items"];
  readonly listCursor: string | null;
  readonly selectedId: string | null;
  readonly transcript: SupportClientTranscript | null;
  readonly drafts: Readonly<Record<string, string>>;
  readonly isHistory: boolean;
  readonly availability: SupportClientAvailability | null;
};

/** Owns one device/account history and its HTTP lifetime, independently of app providers. */
export class SupportController {
  private state: SupportViewState = {
    phase: "loading",
    busy: false,
    hasPendingSend: false,
    files: {},
    view: "new",
    error: null,
    cases: [],
    listCursor: null,
    selectedId: null,
    transcript: null,
    drafts: {},
    isHistory: false,
    availability: null,
  };
  private readonly listeners = new Set<() => void>();
  private readonly requests = new Set<AbortController>();
  private session: SupportGuestSession | null = null;
  private pendingSession: SupportGuestSession | null = null;
  private readonly pendingSends = new Map<string, () => Promise<void>>();
  private readonly viewed = new Set<string>();
  private readonly acknowledged = new Set<string>();
  private epoch = 0;
  private running = false;
  private alive = false;
  private active: boolean;
  private retryAction: (() => Promise<void>) | null = null;
  private readonly key: string;
  private poll: Promise<void> | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  constructor(private options: SupportOptions) {
    this.active = options.active ?? true;
    this.key = `m5kdev_support_v1_${JSON.stringify([options.apiUrl, options.product, options.scope])
      .split("")
      .map((character) => character.charCodeAt(0).toString(16))
      .join("_")}`;
  }
  readonly snapshot = (): SupportViewState => this.state;
  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  private change(patch: Partial<SupportViewState>): void {
    if (!this.alive) return;
    this.state = { ...this.state, ...patch };
    this.state = {
      ...this.state,
      hasPendingSend: this.pendingSends.has(this.state.selectedId ?? "new"),
    };
    for (const listener of this.listeners) listener();
  }
  private current(epoch: number): boolean {
    return this.alive && this.epoch === epoch;
  }
  private async request<T>(input: {
    readonly path: string;
    readonly body?: unknown;
    readonly schema: z.ZodType<T>;
    readonly token?: string;
  }): Promise<T> {
    const controller = new AbortController();
    this.requests.add(controller);
    try {
      return await withDeadline(controller, (signal) =>
        requestSupport({
          ...input,
          apiUrl: this.options.apiUrl,
          product: this.options.product,
          token: input.token ?? this.session?.token,
          signal,
          transport: this.options.transport ?? fetch,
        })
      );
    } finally {
      this.requests.delete(controller);
    }
  }

  async start(): Promise<void> {
    this.alive = true;
    const epoch = ++this.epoch;
    this.change({ phase: "loading", busy: false });
    let stored: unknown;
    try {
      stored = await sessionOperation(this.options.storage, this.key, () =>
        this.options.storage.read(this.key)
      );
    } catch {
      if (this.current(epoch)) {
        this.retryAction = () => this.start();
        this.change({ phase: "storageError", error: "storage" });
      }
      return;
    }
    if (!this.current(epoch)) return;
    this.retryAction = null;
    if (stored != null) {
      const parsed = supportGuestSessionSchema.safeParse(stored);
      if (!parsed.success || Date.parse(parsed.data.expiresAt) <= Date.now()) {
        this.change({ phase: "expired", error: "expired" });
        return;
      }
      this.session = parsed.data;
      this.change({ phase: "ready", view: "list", error: null });
      if (this.active) await this.refresh();
    } else this.change({ phase: "ready", error: null });
    this.schedule();
  }
  dispose(): void {
    this.alive = false;
    this.epoch++;
    this.cancel();
  }
  private cancel(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    for (const request of this.requests) request.abort();
  }
  private schedule(): void {
    if (this.timer) clearTimeout(this.timer);
    if (
      !this.alive ||
      !this.active ||
      !this.session ||
      this.state.phase !== "ready" ||
      this.state.error === "rateLimited"
    )
      return;
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.refresh();
    }, 5000);
  }
  private async refresh(): Promise<void> {
    if (
      !this.alive ||
      !this.active ||
      !this.session ||
      this.running ||
      this.poll ||
      this.state.phase !== "ready" ||
      this.state.error === "rateLimited"
    ) {
      this.schedule();
      return;
    }
    this.poll = this.synchronize()
      .catch((error) => this.fail(error))
      .finally(() => {
        this.poll = null;
        this.schedule();
        void this.flushViews();
      });
    await this.poll;
  }
  private fail(error: unknown): void {
    if (!this.alive || !this.active || error instanceof SupportCancelledError) return;
    const failure =
      error instanceof SupportFileError
        ? error.invalid
          ? "invalidFile"
          : "file"
        : error instanceof SupportStorageError
          ? "storage"
          : error instanceof SupportRequestError
            ? error.status === 401
              ? "expired"
              : error.status === 429
                ? "rateLimited"
                : [400, 403, 404, 409].includes(error.status)
                  ? "rejected"
                  : "request"
            : "request";
    this.change({
      error: failure,
      ...(failure === "expired"
        ? {
            phase: "expired",
            cases: [],
            selectedId: null,
            transcript: null,
            view: "new",
            drafts: {
              ...this.state.drafts,
              new: this.state.drafts[this.state.selectedId ?? "new"] ?? "",
            },
          }
        : {}),
    });
  }
  update(options: SupportOptions): void {
    this.options = options;
  }
  setActive(value: boolean): void {
    if (this.active === value) return;
    this.active = value;
    if (!value) this.cancel();
    else if (this.session && this.state.phase !== "expired") void this.refresh();
  }
  setDraft(value: string): void {
    this.change({ drafts: { ...this.state.drafts, [this.state.selectedId ?? "new"]: value } });
  }
  private async operate(action: () => Promise<void>): Promise<void> {
    if (this.running || !this.active || !this.alive) return;
    const epoch = this.epoch;
    this.running = true;
    this.change({ busy: true, error: null });
    try {
      await this.poll;
      if (!this.current(epoch) || !this.active) return;
      await action();
      if (this.current(epoch)) this.retryAction = null;
    } catch (error) {
      if (this.current(epoch)) {
        this.retryAction =
          error instanceof SupportRequestError && [400, 403, 404, 409].includes(error.status)
            ? null
            : action;
        this.fail(error);
      }
    } finally {
      this.running = false;
      if (this.current(epoch)) {
        this.change({ busy: false });
        this.schedule();
        void this.flushViews();
      }
    }
  }
  async retry(): Promise<void> {
    if (this.state.phase === "storageError") {
      await this.start();
      return;
    }
    if (this.state.error === "file") {
      await this.send();
      return;
    }
    if (this.retryAction) await this.operate(this.retryAction);
    else {
      this.change({ error: null });
      await this.refresh();
    }
  }
  async startNewHistory(): Promise<void> {
    await this.operate(async () => {
      const draft = this.state.drafts[this.state.selectedId ?? "new"] ?? "";
      try {
        await sessionOperation(this.options.storage, this.key, () =>
          this.options.storage.remove(this.key)
        );
      } catch {
        throw new SupportStorageError();
      }
      this.session = null;
      this.pendingSession = null;
      this.pendingSends.clear();
      this.viewed.clear();
      this.acknowledged.clear();
      this.change({
        phase: "ready",
        error: null,
        view: "new",
        selectedId: null,
        transcript: null,
        cases: [],
        listCursor: null,
        availability: null,
        files: {},
        drafts: { new: draft },
      });
    });
  }
  private async ensureSession(): Promise<void> {
    const epoch = this.epoch;
    const session = await sessionOperation(this.options.storage, this.key, async () => {
      if (!this.current(epoch) || !this.active) throw new SupportCancelledError();
      let stored: unknown;
      try {
        stored = await this.options.storage.read(this.key);
      } catch {
        throw new SupportStorageError();
      }
      if (stored != null) {
        const parsed = supportGuestSessionSchema.safeParse(stored);
        if (!parsed.success || Date.parse(parsed.data.expiresAt) <= Date.now())
          throw new SupportRequestError(401);
        return parsed.data;
      }
      this.pendingSession ??= await this.request({
        path: "/sessions",
        body: { ...this.options.customer, uiLocale: this.options.locale ?? "en" },
        schema: supportGuestSessionSchema,
      });
      try {
        await this.options.storage.write({ key: this.key, session: this.pendingSession });
      } catch {
        throw new SupportStorageError();
      }
      return this.pendingSession;
    });
    if (!this.current(epoch) || !this.active) throw new SupportCancelledError();
    this.session = session;
    this.pendingSession = null;
  }

  private async refreshList(): Promise<void> {
    const list = await this.request({ path: "/cases?limit=30", schema: supportClientListSchema });
    if (!this.alive) return;
    const freshIds = new Set(list.items.map((item) => item.id));
    const older = this.state.cases.filter((item) => !freshIds.has(item.id));
    this.change({
      cases: [...list.items, ...older],
      listCursor: older.length ? this.state.listCursor : list.cursor,
    });
    const availability = await this.request({
      path: "/availability",
      schema: supportClientAvailabilitySchema,
    });
    this.change({ availability });
  }
  private async synchronize(): Promise<void> {
    const selected = this.state.selectedId;
    if (selected && !this.state.transcript) {
      const transcript = await this.request({
        path: `/cases/${encodeURIComponent(selected)}`,
        schema: supportClientTranscriptSchema,
      });
      if (this.state.selectedId !== selected) return;
      this.change({ transcript, isHistory: false });
    } else if (selected && this.state.transcript) {
      let more = true;
      for (let page = 0; page < 10 && more; page++) {
        const transcript = this.state.transcript;
        if (!transcript || this.state.selectedId !== selected) return;
        const result = await this.request({
          path: `/cases/${encodeURIComponent(selected)}/changes?limit=50&cursor=${encodeURIComponent(transcript.cursor)}`,
          schema: supportClientSyncSchema,
        });
        if (this.state.selectedId !== selected) return;
        const messages = new Map(transcript.messages.map((message) => [message.id, message]));
        for (const message of result.messages)
          if (!this.state.isHistory || messages.has(message.id)) messages.set(message.id, message);
        let next = {
          ...transcript,
          case: result.case,
          cursor: result.cursor,
          messages: [...messages.values()].sort((a, b) => a.sequence - b.sequence),
        };
        if (
          transcript.case.status !== result.case.status ||
          transcript.case.cycle !== result.case.cycle
        ) {
          const latest = await this.request({
            path: `/cases/${encodeURIComponent(selected)}`,
            schema: supportClientTranscriptSchema,
          });
          if (this.state.selectedId !== selected) return;
          next = this.state.isHistory ? { ...next, feedback: latest.feedback } : latest;
        }
        this.change({ transcript: next });
        more = result.hasMore;
      }
    }
    await this.refreshList();
  }
  async moreCases(): Promise<void> {
    const cursor = this.state.listCursor;
    if (!cursor) return;
    await this.operate(async () => {
      const page = await this.request({
        path: `/cases?limit=30&cursor=${encodeURIComponent(cursor)}`,
        schema: supportClientListSchema,
      });
      const items = new Map([...this.state.cases, ...page.items].map((item) => [item.id, item]));
      this.change({ cases: [...items.values()], listCursor: page.cursor });
    });
  }
  async older(): Promise<void> {
    const transcript = this.state.transcript;
    if (!transcript?.hasOlder || !transcript.messages.length) return;
    const id = transcript.case.id;
    const sequence = Math.min(...transcript.messages.map((message) => message.sequence));
    await this.operate(async () => {
      const page = await this.request({
        path: `/cases/${encodeURIComponent(id)}?limit=50&beforeSequence=${sequence}`,
        schema: supportClientTranscriptSchema,
      });
      this.change({ transcript: page, isHistory: true });
    });
  }
  async latest(): Promise<void> {
    const id = this.state.selectedId;
    if (!id) return;
    await this.operate(async () => {
      const transcript = await this.request({
        path: `/cases/${encodeURIComponent(id)}`,
        schema: supportClientTranscriptSchema,
      });
      this.change({ transcript, isHistory: false });
    });
  }
  markViewed(ids: readonly string[]): void {
    const messages = this.state.transcript?.messages ?? [];
    for (const message of messages)
      if (
        ids.includes(message.id) &&
        message.authorKind !== "user" &&
        message.publishedAt &&
        !message.redactedAt &&
        !this.acknowledged.has(message.id)
      )
        this.viewed.add(message.id);
    void this.flushViews();
  }
  private async flushViews(): Promise<void> {
    if (
      !this.alive ||
      !this.active ||
      this.running ||
      this.poll ||
      !this.state.transcript ||
      !this.viewed.size ||
      this.state.phase !== "ready" ||
      this.state.error === "rateLimited"
    )
      return;
    const transcript = this.state.transcript;
    const messageIds = [...this.viewed].slice(0, 100);
    this.poll = this.request({
      path: `/cases/${encodeURIComponent(transcript.case.id)}/read`,
      body: { throughSequence: transcript.case.lastSequence, messageIds },
      schema: supportReadResponseSchema,
    })
      .then(() => {
        for (const id of messageIds) {
          this.viewed.delete(id);
          this.acknowledged.add(id);
        }
      })
      .catch((error) => this.fail(error))
      .finally(() => {
        this.poll = null;
        this.schedule();
      });
    await this.poll;
  }
  async pickFiles(): Promise<void> {
    const key = this.state.selectedId;
    if (!key || !this.options.pickAttachments || this.pendingSends.has(key)) return;
    await this.operate(async () => {
      const files = (await this.options.pickAttachments?.()) ?? [];
      const existing = this.state.files[key] ?? [];
      if (
        existing.length + files.length > 5 ||
        files.some(
          (file) =>
            !supportUploadSchema.omit({ id: true }).safeParse(file).success ||
            file.sizeBytes > 10 * 1024 * 1024
        )
      )
        throw new SupportFileError(true);
      this.change({
        files: {
          ...this.state.files,
          [key]: [
            ...existing,
            ...files.map((file) => ({
              id: `${Date.now()}-${Math.random()}`,
              file,
              uploaded: false,
            })),
          ],
        },
      });
    });
  }
  removeFile(id: string): void {
    const key = this.state.selectedId;
    if (!key || this.running || this.pendingSends.has(key)) return;
    this.retryAction = null;
    this.change({
      error: null,
      files: {
        ...this.state.files,
        [key]: (this.state.files[key] ?? []).filter((file) => file.id !== id),
      },
    });
  }
  private changeFile(input: { readonly key: string; readonly file: PendingFile }): void {
    this.change({
      files: {
        ...this.state.files,
        [input.key]: (this.state.files[input.key] ?? []).map((file) =>
          file.id === input.file.id ? input.file : file
        ),
      },
    });
  }
  private async uploadFiles(input: {
    readonly key: string;
    readonly files: readonly PendingFile[];
  }): Promise<readonly string[]> {
    const ids: string[] = [];
    for (const original of input.files) {
      const file =
        (this.state.files[input.key] ?? []).find((value) => value.id === original.id) ?? original;
      const reservation =
        file.reservation ??
        (await this.request({
          path: `/cases/${encodeURIComponent(input.key)}/uploads`,
          body: {
            originalName: file.file.originalName,
            contentType: file.file.contentType,
            sizeBytes: file.file.sizeBytes,
          },
          schema: supportUploadResponseSchema,
        }));
      if (!file.reservation) this.changeFile({ key: input.key, file: { ...file, reservation } });
      if (!file.uploaded) {
        const controller = new AbortController();
        this.requests.add(controller);
        try {
          await withDeadline(controller, async () => {
            const bytes = await file.file.read(controller.signal);
            if (controller.signal.aborted) throw new Error("Support attachment cancelled");
            const url = supportLink(reservation.url);
            if (!url) throw new Error("Invalid upload URL");
            const response = await (this.options.transport ?? fetch)(url, {
              method: "PUT",
              headers: { "Content-Type": file.file.contentType },
              credentials: "omit",
              signal: controller.signal,
              body: bytes,
            });
            if (controller.signal.aborted) throw new SupportCancelledError();
            if (!response.ok) {
              // A definitive expired/unauthorized URL can be renewed. Ambiguous transport
              // failures retain the reservation and exact successful uploads are untouched.
              if ([401, 403, 410].includes(response.status))
                this.changeFile({ key: input.key, file: { ...file, reservation: undefined } });
              throw new Error("Support attachment failed");
            }
            if (controller.signal.aborted) throw new SupportCancelledError();
            this.changeFile({ key: input.key, file: { ...file, reservation, uploaded: true } });
          });
        } catch {
          if (controller.signal.aborted && !this.active) throw new SupportCancelledError();
          throw new SupportFileError();
        } finally {
          this.requests.delete(controller);
        }
      }
      ids.push(reservation.fileId);
    }
    return ids;
  }
  async openLink(url: string): Promise<void> {
    await this.operate(async () => {
      const safe = supportLink(url);
      if (!safe || !this.options.openUrl) throw new Error("Unavailable link");
      await this.options.openUrl(safe);
    });
  }
  async download(fileId: string): Promise<void> {
    const id = this.state.selectedId;
    if (!id) return;
    await this.operate(async () => {
      const result = await this.request({
        path: `/cases/${encodeURIComponent(id)}/download`,
        body: { fileId },
        schema: supportDownloadResponseSchema,
      });
      const safe = supportLink(result.url);
      if (!safe || !this.options.openUrl) throw new Error("Unavailable download");
      await this.options.openUrl(safe);
    });
  }
  async rate(score: -1 | 0 | 1): Promise<void> {
    const transcript = this.state.transcript;
    if (!transcript?.feedback.eligible) return;
    const id = transcript.case.id;
    const cycle = transcript.feedback.cycle;
    await this.operate(async () => {
      await this.request({
        path: `/cases/${encodeURIComponent(id)}/feedback`,
        body: { cycle, score },
        schema: z.object({ cycle: z.number(), score: z.number() }),
      });
      if (this.state.transcript?.case.id === id)
        this.change({
          transcript: {
            ...this.state.transcript,
            feedback: { ...this.state.transcript.feedback, score },
          },
        });
    });
  }
  async open(id: string): Promise<void> {
    if (this.running) return;
    this.viewed.clear();
    this.change({ view: "case", selectedId: id, transcript: null, isHistory: false, error: null });
    await this.operate(async () => {
      const transcript = await this.request({
        path: `/cases/${encodeURIComponent(id)}`,
        schema: supportClientTranscriptSchema,
      });
      this.change({ transcript });
    });
  }
  newConversation(): void {
    if (!this.running) {
      this.viewed.clear();
      this.change({ view: "new", selectedId: null, transcript: null, error: null });
    }
  }
  back(): void {
    if (!this.running) {
      this.viewed.clear();
      this.change({ view: "list", selectedId: null, transcript: null, error: null });
    }
  }
  async human(): Promise<void> {
    const id = this.state.selectedId;
    if (!id) return;
    await this.operate(async () => {
      const accepted = await this.request({
        path: `/cases/${encodeURIComponent(id)}/human`,
        body: {},
        schema: supportClientCaseSchema,
      });
      if (this.state.transcript)
        this.change({ transcript: { ...this.state.transcript, case: accepted } });
      const transcript = await this.request({
        path: `/cases/${encodeURIComponent(id)}`,
        schema: supportClientTranscriptSchema,
      });
      this.change({ transcript, isHistory: false });
      await this.refreshList();
    });
  }
  async send(): Promise<void> {
    if (this.state.phase !== "ready") return;
    const key = this.state.selectedId ?? "new";
    const pending = this.pendingSends.get(key);
    if (pending) {
      await this.operate(pending);
      return;
    }
    const body = this.state.drafts[key] ?? "";
    const files = this.state.files[key] ?? [];
    if (!body.trim() && !files.length) return;
    const clientId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
    const command = { clientId, body, source: this.options.source ?? "mobile" };
    const locale = this.options.locale ?? "en";
    let progress:
      | { readonly kind: "send"; readonly attachmentIds: readonly string[] | null }
      | { readonly kind: "read"; readonly id: string }
      | { readonly kind: "refresh" } = { kind: "send", attachmentIds: null };
    const action = async (): Promise<void> => {
      try {
        if (progress.kind === "send") {
          await this.ensureSession();
          const attachmentIds =
            progress.attachmentIds ?? (key === "new" ? [] : await this.uploadFiles({ key, files }));
          progress = { kind: "send", attachmentIds };
          let id: string;
          if (key === "new") {
            const created = await this.request({
              path: "/cases",
              body: { ...command, uiLocale: locale },
              schema: supportClientCaseSchema,
            });
            id = created.id;
          } else {
            await this.request({
              path: `/cases/${encodeURIComponent(key)}/messages`,
              body: { ...command, locale, attachmentIds },
              schema: supportClientMessageSchema,
            });
            id = key;
          }
          progress = { kind: "read", id };
        }
        if (progress.kind === "read") {
          const id = progress.id;
          const transcript = await this.request({
            path: `/cases/${encodeURIComponent(id)}`,
            schema: supportClientTranscriptSchema,
          });
          const remaining = this.state.drafts[key] === body ? "" : (this.state.drafts[key] ?? "");
          this.pendingSends.delete(key);
          this.change({
            view: "case",
            selectedId: id,
            transcript,
            isHistory: false,
            files: { ...this.state.files, [key]: [] },
            drafts: { ...this.state.drafts, [key]: "", [id]: remaining },
          });
          progress = { kind: "refresh" };
        }
        await this.refreshList();
      } catch (error) {
        // Before message submission, attachments remain editable. Once POST starts,
        // retain the exact command until acceptance or a definite rejection.
        if (
          (progress.kind === "send" && progress.attachmentIds === null) ||
          (error instanceof SupportRequestError && [400, 403, 404, 409].includes(error.status))
        )
          this.pendingSends.delete(key);
        throw error;
      }
    };
    this.pendingSends.set(key, action);
    await this.operate(action);
  }
}
