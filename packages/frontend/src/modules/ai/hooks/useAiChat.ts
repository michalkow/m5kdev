import { type Chat, useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import { useEffect, useMemo } from "react";
import { useAppConfig } from "../../app/hooks/useAppConfig";
import { hydrateConversation } from "./hydrateConversation";
import { createAiStreamChat } from "./useAiStream";

export interface UseAiChatParams {
  readonly agentId: string;
  readonly threadId: string;
  readonly preservePartial?: boolean;
}

export interface GetOrCreateAiChatParams {
  readonly serverUrl: string;
  readonly agentId: string;
  readonly threadId: string;
  readonly preservePartial?: boolean;
}

const chats = new Map<string, Chat<UIMessage>>();
const hydrated = new WeakSet<Chat<UIMessage>>();
const conversationMemory = new Map<string, boolean>();

function chatKey(serverUrl: string, agentId: string, threadId: string): string {
  return JSON.stringify([serverUrl, agentId, threadId]);
}

export function setConversationHasMemory(params: {
  readonly serverUrl: string;
  readonly agentId: string;
  readonly threadId: string;
  readonly memory: boolean;
}): void {
  conversationMemory.set(chatKey(params.serverUrl, params.agentId, params.threadId), params.memory);
}

function lastUserMessage(messages: UIMessage[]): UIMessage[] {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message?.role === "user") return [message];
  }
  return [];
}

export function getOrCreateAiChat({
  serverUrl,
  agentId,
  threadId,
  preservePartial = false,
}: GetOrCreateAiChatParams): Chat<UIMessage> {
  const key = chatKey(serverUrl, agentId, threadId);
  const cacheKey = JSON.stringify([serverUrl, agentId, threadId, preservePartial]);
  const existing = chats.get(cacheKey);
  if (existing) return existing;
  const created = createAiStreamChat<UIMessage>(
    {
      transport: new DefaultChatTransport({
        api: `${serverUrl}/ai/chat/${agentId}`,
        credentials: "include",
        body: { threadId },
        prepareSendMessagesRequest: ({
          messages,
          body,
        }: {
          messages: UIMessage[];
          body?: unknown;
        }) => {
          const base = typeof body === "object" && body !== null ? body : {};
          if (conversationMemory.get(key)) {
            return {
              body: {
                ...base,
                messages: lastUserMessage(messages),
                memory: { thread: threadId },
              },
            };
          }
          return {
            body: {
              ...base,
              messages,
            },
          };
        },
      }),
    },
    preservePartial
  );
  chats.set(cacheKey, created);
  return created;
}

export function useAiChat({
  agentId,
  threadId,
  preservePartial = false,
}: UseAiChatParams): ReturnType<typeof useChat> {
  const { serverUrl } = useAppConfig();
  const key = chatKey(serverUrl, agentId, threadId);

  const chat = useMemo(
    () => getOrCreateAiChat({ serverUrl, agentId, threadId, preservePartial }),
    [agentId, serverUrl, threadId, preservePartial]
  );

  useEffect(() => {
    if (hydrated.has(chat)) return;
    hydrated.add(chat);
    void hydrateConversation({ serverUrl, agentId, threadId })
      .then((body) => {
        if (chat.messages.length === 0) chat.messages = body.messages;
        setConversationHasMemory({ serverUrl, agentId, threadId, memory: body.memory });
      })
      .catch(() => hydrated.delete(chat));
  }, [agentId, chat, key, serverUrl, threadId]);

  return useChat({ chat });
}
