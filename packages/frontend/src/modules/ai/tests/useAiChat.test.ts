/** @jest-environment jsdom */

import { useChat } from "@ai-sdk/react";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { AppConfigContext } from "../../app/components/AppConfigProvider";
import * as hydration from "../hooks/hydrateConversation";
import { getOrCreateAiChat, setConversationHasMemory, useAiChat } from "../hooks/useAiChat";

interface TransportInit {
  readonly api: string;
  readonly body?: unknown;
  readonly prepareSendMessagesRequest?: (options: { messages: unknown[]; body?: unknown }) => {
    body: unknown;
  };
}

class MockChat {
  messages: unknown[] = [];
  constructor(public readonly init: { transport: { init: TransportInit } }) {}
}

jest.mock("@ai-sdk/react", () => ({
  useChat: jest.fn(),
}));

jest.mock("../hooks/useAiStream", () => ({
  createAiStreamChat: (options: ConstructorParameters<typeof MockChat>[0]) => new MockChat(options),
}));

jest.mock("ai", () => ({
  DefaultChatTransport: class DefaultChatTransport {
    constructor(public readonly init: TransportInit) {}
  },
}));

function asMockChat(chat: unknown): MockChat {
  if (chat instanceof MockChat) return chat;
  throw new Error("expected a Chat with transport init");
}

it("reuses the hydrated Chat after unmounting and remounting the conversation", async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const hydrate = jest.spyOn(hydration, "hydrateConversation").mockResolvedValue({
    messages: [{ id: "saved", role: "user", parts: [{ type: "text", text: "Hello" }] }],
    memory: true,
  });
  const serverUrl = "http://server.test";
  function Conversation() {
    useAiChat({ agentId: "writer", threadId: "thread-persist" });
    return null;
  }
  async function mount() {
    jest.mocked(useChat).mockClear();
    const root = createRoot(document.createElement("div"));
    try {
      await act(async () => {
        root.render(
          createElement(
            AppConfigContext.Provider,
            {
              value: { appName: "Chat", appUrl: serverUrl, serverUrl },
            },
            createElement(Conversation)
          )
        );
      });
      const options = jest.mocked(useChat).mock.calls.at(-1)?.[0];
      return asMockChat(options && "chat" in options ? options.chat : undefined);
    } finally {
      await act(async () => root.unmount());
    }
  }

  try {
    const first = await mount();
    expect(first.messages).toEqual([expect.objectContaining({ id: "saved" })]);
    expect(await mount()).toBe(first);
    expect(hydrate).toHaveBeenCalledTimes(1);
  } finally {
    hydrate.mockRestore();
  }
});

describe("getOrCreateAiChat", () => {
  const history = [
    { id: "1", role: "user", parts: [{ type: "text", text: "Hi" }] },
    { id: "2", role: "assistant", parts: [{ type: "text", text: "Hello" }] },
    { id: "3", role: "user", parts: [{ type: "text", text: "More" }] },
  ];

  it("reuses the cached Chat for the same server, agent and thread", () => {
    const first = getOrCreateAiChat({
      serverUrl: "http://server.test",
      agentId: "writer",
      threadId: "thread-shared",
    });
    const second = getOrCreateAiChat({
      serverUrl: "http://server.test",
      agentId: "writer",
      threadId: "thread-shared",
    });

    expect(second).toBe(first);
  });

  it("sends the full in-memory history on POST", () => {
    const chat = asMockChat(
      getOrCreateAiChat({
        serverUrl: "http://server.test",
        agentId: "writer",
        threadId: "thread-history",
      })
    );
    const prepared = chat.init.transport.init.prepareSendMessagesRequest?.({
      messages: history,
      body: chat.init.transport.init.body,
    });

    expect(chat.init.transport.init.api).toBe("http://server.test/ai/chat/writer");
    expect(prepared?.body).toEqual({
      threadId: "thread-history",
      messages: history,
    });
  });

  it("sends only the last user message and memory.thread when Memory is on", () => {
    setConversationHasMemory({
      serverUrl: "http://server.test",
      agentId: "writer",
      threadId: "thread-memory",
      memory: true,
    });
    const chat = asMockChat(
      getOrCreateAiChat({
        serverUrl: "http://server.test",
        agentId: "writer",
        threadId: "thread-memory",
      })
    );
    const prepared = chat.init.transport.init.prepareSendMessagesRequest?.({
      messages: history,
      body: chat.init.transport.init.body,
    });

    const otherServer = asMockChat(
      getOrCreateAiChat({
        serverUrl: "http://other.test",
        agentId: "writer",
        threadId: "thread-memory",
      })
    );
    expect(
      otherServer.init.transport.init.prepareSendMessagesRequest?.({
        messages: history,
        body: otherServer.init.transport.init.body,
      }).body
    ).toEqual({ threadId: "thread-memory", messages: history });

    expect(prepared?.body).toEqual({
      threadId: "thread-memory",
      messages: [history[2]],
      memory: { thread: "thread-memory" },
    });
  });
});
