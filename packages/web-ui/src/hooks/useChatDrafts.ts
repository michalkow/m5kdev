import { useState } from "react";

export type ChatDraft = {
  caseId: string | null;
  reply: string;
  note: string;
  internal: boolean;
  preview: boolean;
  recipient: string;
  recipientName: string;
};
export const freshChatDraft = (caseId: string | null): ChatDraft => ({
  caseId,
  reply: "",
  note: "",
  internal: false,
  preview: false,
  recipient: "",
  recipientName: "",
});

export type ChatDrafts = {
  drafts: Record<string, ChatDraft>;
  update: (id: string | null, change: (current: ChatDraft) => ChatDraft) => void;
};
export function useChatDrafts(): ChatDrafts {
  const [drafts, setDrafts] = useState<Record<string, ChatDraft>>({});
  const update = (id: string | null, change: (current: ChatDraft) => ChatDraft) => {
    const key = id ?? "new";
    setDrafts((all) => ({ ...all, [key]: change(all[key] ?? freshChatDraft(id)) }));
  };
  return { drafts, update };
}
