import { Chat, useChat } from "@ai-sdk/react";
import type { ChatInit, UIMessage } from "ai";
import { useMemo } from "react";
import { settleFailedDraft } from "./failedDraft";

export function createAiStreamChat<T extends UIMessage>(
  options: ChatInit<T>,
  preservePartial = false
): Chat<T> {
  const chat: Chat<T> = new Chat<T>({
    ...options,
    onFinish(event) {
      if (event.isAbort || event.isDisconnect || event.isError || event.finishReason === "error") {
        chat.messages = settleFailedDraft(chat.messages, event.message.id, preservePartial);
      }
      options.onFinish?.(event);
    },
  });
  return chat;
}

/** Pass stable SDK chat options. Typed data parts carry structured values and progress events. */
export function useAiStream<T extends UIMessage>(options: ChatInit<T>, preservePartial = false) {
  const chat = useMemo(
    () => createAiStreamChat(options, preservePartial),
    [options, preservePartial]
  );
  return useChat<T>({ chat });
}
