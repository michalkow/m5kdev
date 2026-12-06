import { z } from "zod";

export type SupportTransport = (
  url: string,
  init: RequestInit
) => Promise<{ readonly ok: boolean; readonly status: number; json(): Promise<unknown> }>;

export class SupportCancelledError extends Error {}

export class SupportRequestError extends Error {
  constructor(readonly status: number) {
    super("Support request failed");
  }
}

/** Validate network data once, at the HTTP boundary. Never send a guest token in a URL. */
export async function requestSupport<T>(input: {
  readonly apiUrl: string;
  readonly product: string;
  readonly path: string;
  readonly token?: string;
  readonly body?: unknown;
  readonly schema: z.ZodType<T>;
  readonly signal: AbortSignal;
  readonly transport: SupportTransport;
}): Promise<T> {
  const base = new URL(input.apiUrl);
  if (
    (base.protocol !== "https:" &&
      !(
        base.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(base.hostname)
      )) ||
    base.username ||
    base.password ||
    base.search ||
    base.hash ||
    !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(input.product)
  )
    throw new Error("Invalid Support endpoint");
  const response = await input.transport(
    `${input.apiUrl.replace(/\/$/, "")}/api/v1/support/guest/${input.product}${input.path}`,
    {
      method: input.body === undefined ? "GET" : "POST",
      credentials: "omit",
      signal: input.signal,
      headers: {
        ...(input.token ? { Authorization: `Bearer ${input.token}` } : {}),
        ...(input.body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      ...(input.body === undefined ? {} : { body: JSON.stringify(input.body) }),
    }
  );
  if (input.signal.aborted) throw new SupportCancelledError();
  if (!response.ok) throw new SupportRequestError(response.status);
  const value = await response.json();
  if (input.signal.aborted) throw new SupportCancelledError();
  return input.schema.parse(value);
}

export const supportUploadResponseSchema = z.object({ fileId: z.string(), url: z.url() });
export const supportDownloadResponseSchema = z.object({
  url: z.url(),
  expiresAt: z.iso.datetime(),
});
export const supportReadResponseSchema = z.object({ sequence: z.number() });

export function supportLink(value: string): string | null {
  try {
    const url = new URL(value);
    return ["https:", "http:"].includes(url.protocol) && !url.username && !url.password
      ? url.href
      : null;
  } catch {
    return null;
  }
}
