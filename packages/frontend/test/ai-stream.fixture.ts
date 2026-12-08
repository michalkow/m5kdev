import assert from "node:assert/strict";
import type { UIMessageChunk } from "ai";
import { isIncompleteDraft } from "../src/modules/ai/hooks/failedDraft";
import { createAiStreamChat } from "../src/modules/ai/hooks/useAiStream";

async function verify(terminal: "abort" | "eof" | "finish" | "error-finish") {
  for (const preserve of [false, true]) {
    const chunks: UIMessageChunk[] = [
      { type: "start", messageId: "draft" },
      { type: "text-start", id: "txt" },
      { type: "text-delta", id: "txt", delta: "hello" },
      ...(terminal === "abort" ? [{ type: "abort" as const }] : []),
      ...(terminal === "error-finish"
        ? [{ type: "finish" as const, finishReason: "error" as const }]
        : []),
      ...(terminal === "finish"
        ? [{ type: "finish" as const, finishReason: "stop" as const }]
        : []),
    ];
    const chat = createAiStreamChat(
      {
        transport: {
          async sendMessages() {
            return new ReadableStream({
              start(controller) {
                for (const chunk of chunks) controller.enqueue(chunk);
                controller.close();
              },
            });
          },
          async reconnectToStream() {
            return null;
          },
        },
      },
      preserve
    );
    await chat.sendMessage({ text: "question" });
    const drafts = chat.messages.filter((message) => message.role === "assistant");
    assert.equal(chat.status, terminal === "finish" ? "ready" : "error");
    assert.equal(Boolean(chat.error), terminal !== "finish");
    assert.equal(drafts.length, terminal === "finish" || preserve ? 1 : 0);
    if (drafts.length) assert.equal(isIncompleteDraft(drafts[0]), terminal !== "finish");
  }
}
Promise.all([verify("abort"), verify("eof"), verify("finish"), verify("error-finish")]).catch(
  (error) => {
    console.error(error);
    process.exitCode = 1;
  }
);
