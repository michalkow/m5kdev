import type { UIMessage } from "ai";
import { isIncompleteDraft, settleFailedDraft } from "../hooks/failedDraft";

const messages: UIMessage[] = [
  { id: "old", role: "assistant", parts: [{ type: "text", text: "old" }] },
  { id: "ask", role: "user", parts: [{ type: "text", text: "question" }] },
  { id: "draft", role: "assistant", parts: [{ type: "text", text: "partial" }] },
];
it("discards only the active failed draft or marks it incomplete on opt-in", () => {
  expect(settleFailedDraft(messages, "draft", false)).toEqual(messages.slice(0, 2));
  expect(settleFailedDraft(messages, "absent", false)).toEqual(messages);
  const kept = settleFailedDraft(messages, "draft", true);
  expect(kept[2].parts).toEqual(messages[2].parts);
  expect(kept.map(isIncompleteDraft)).toEqual([false, false, true]);
});
