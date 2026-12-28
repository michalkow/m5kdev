import type { EmailTranslateFn } from "@m5kdev/email/types";

export function resolveT(t?: EmailTranslateFn): EmailTranslateFn {
  return t ?? ((key) => key);
}
