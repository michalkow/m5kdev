import { MastraError } from "@mastra/core/error";
import { APICallError, NoObjectGeneratedError, RetryError } from "ai";
import { AIAllowanceExceededError } from "./ai.allowances";
import { SafeOutputError } from "./ai.runtime";
import { StrictOutputError } from "./ai.structured";

/** Classify a failed call without exposing SDK request bodies or treating unknown errors as retryable. */
export function classifyAIFailure(failure: unknown) {
  let error = failure;
  const seen = new Set<unknown>();
  let fallback: "unknown" | "provider" | "transport" = "unknown";
  while (error instanceof Error && !seen.has(error)) {
    seen.add(error);
    if (error instanceof AIAllowanceExceededError) return "allowance_exceeded" as const;
    if (error instanceof StrictOutputError) return "strict_validation" as const;
    if (error instanceof SafeOutputError)
      return error.finishReason === "length"
        ? ("output_truncated" as const)
        : ("safe_validation" as const);
    if (NoObjectGeneratedError.isInstance(error))
      return error.finishReason === "length"
        ? ("output_truncated" as const)
        : ("safe_validation" as const);
    if (error.name === "TimeoutError") return "timeout" as const;
    if (error.name === "AbortError") return "cancelled" as const;
    if (APICallError.isInstance(error)) {
      switch (error.statusCode) {
        case 429:
          return "rate_limit" as const;
        case 404:
          return "model_unavailable" as const;
        case 401:
        case 403:
          return "authentication" as const;
        case 408:
        case 504:
          return "timeout" as const;
      }
      fallback = error.statusCode === undefined ? "transport" : "provider";
    }
    if (error instanceof MastraError && error.category === "THIRD_PARTY") fallback = "provider";
    if ("code" in error) {
      if (error.code === "ETIMEDOUT") return "timeout" as const;
      if (
        ["ECONNRESET", "EAI_AGAIN", "UND_ERR_SOCKET", "ECONNREFUSED"].includes(String(error.code))
      )
        return "transport" as const;
    }
    error = RetryError.isInstance(error) ? error.lastError : error.cause;
  }
  return fallback;
}
export type AIFailureKind = ReturnType<typeof classifyAIFailure>;
