import { ok } from "neverthrow";
import type { ServerResult } from "../base/base.dto";

export function isServerResult<T>(value: unknown): value is ServerResult<T> {
  return (
    typeof value === "object" &&
    value !== null &&
    "isErr" in value &&
    typeof (value as { isErr: unknown }).isErr === "function" &&
    "isOk" in value &&
    typeof (value as { isOk: unknown }).isOk === "function"
  );
}

export async function normalizeServerResult<T>(
  result: T | ServerResult<T> | Promise<T | ServerResult<T>>
): Promise<ServerResult<T>> {
  const resolved = await result;
  return isServerResult<T>(resolved) ? resolved : ok(resolved);
}
