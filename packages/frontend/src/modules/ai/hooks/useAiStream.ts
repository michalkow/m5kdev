import { Chat, useChat } from "@ai-sdk/react";
import { type ChatInit, DefaultChatTransport, type UIMessage, type UIMessageChunk } from "ai";
import { useMemo } from "react";
import { settleFailedDraft } from "./failedDraft";

function requireStreamFinish(stream: ReadableStream<UIMessageChunk>) {
  let finished = false;
  return stream.pipeThrough(
    new TransformStream<UIMessageChunk, UIMessageChunk>({
      transform(chunk, controller) {
        if (chunk.type === "abort")
          throw new Error(chunk.reason || "The server stopped the response");
        if (chunk.type === "finish" && chunk.finishReason === "error")
          throw new Error("The server could not finish the response");
        if (chunk.type === "finish" || chunk.type === "error") finished = true;
        controller.enqueue(chunk);
      },
      flush() {
        if (!finished) throw new Error("The connection closed before the response finished");
      },
    })
  );
}

export function createAiStreamChat<T extends UIMessage>(
  options: ChatInit<T>,
  preservePartial = false
): Chat<T> {
  const transport = options.transport ?? new DefaultChatTransport<T>();
  const chat: Chat<T> = new Chat<T>({
    ...options,
    transport: {
      async sendMessages(params) {
        return requireStreamFinish(await transport.sendMessages(params));
      },
      async reconnectToStream(params) {
        const stream = await transport.reconnectToStream(params);
        return stream && requireStreamFinish(stream);
      },
    },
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
