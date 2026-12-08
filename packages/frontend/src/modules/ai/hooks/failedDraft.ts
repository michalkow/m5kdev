import type { UIMessage } from "ai";

export function isIncompleteDraft(message: UIMessage): boolean {
  return "incomplete" in message && message.incomplete === true;
}

export function settleFailedDraft<T extends UIMessage>(
  messages: T[],
  draftId: string,
  preservePartial: boolean
): T[] {
  return messages.flatMap((message) => {
    if (message.role !== "assistant" || message.id !== draftId) return [message];
    return preservePartial ? [{ ...message, incomplete: true }] : [];
  });
}
