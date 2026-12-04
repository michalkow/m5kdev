import { readFileSync } from "node:fs";
import path from "node:path";
import { createInstance } from "i18next";
import type { ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { I18nextProvider } from "react-i18next";

const translations = JSON.parse(
  readFileSync(path.join(__dirname, "../../../../translations/en/web-ui.json"), "utf8")
);

import { SupportMessageList } from "../components/SupportMessageList";

const message = {
  id: "message",
  caseId: "case",
  sequence: 1,
  authorUserId: "alice",
  authorKind: "user",
  visibility: "public",
  attachmentIds: [],
  redactedAt: null,
  authoredLocale: null,
  targetLocale: null,
  publishedBody: null,
  translationState: "none",
  preview: false,
  renditions: [],
  citations: [],
  aiProvenance: null,
  source: "react-native",
  body: '<img src=x onerror="alert(1)">',
  acceptedAt: new Date(0),
  publishedAt: new Date(0),
} satisfies ComponentProps<typeof SupportMessageList>["messages"][number];

it.each([false, true])(
  "renders safe message content and staff source visibility (%s)",
  async (showSource) => {
    const i18n = createInstance();
    await i18n.init({
      lng: "en",
      resources: {
        en: { "web-ui": translations },
      },
    });
    const html = renderToStaticMarkup(
      <I18nextProvider i18n={i18n}>
        <SupportMessageList showSource={showSource} messages={[message]} />
      </I18nextProvider>
    );
    if (showSource) expect(html).toContain("Source: react-native");
    else expect(html).not.toContain("Source: react-native");
    expect(html).toContain("User");
    expect(html).not.toContain(">You ");
    expect(html).toContain('role="log"');
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain("&lt;img");
    expect(html).not.toContain("<img");
  }
);

async function renderMessages(messages: ComponentProps<typeof SupportMessageList>["messages"]) {
  const i18n = createInstance();
  await i18n.init({ lng: "en", resources: { en: { "web-ui": translations } } });
  return renderToStaticMarkup(
    <I18nextProvider i18n={i18n}>
      <SupportMessageList messages={messages} />
    </I18nextProvider>
  );
}

it("renders Markdown replies, original text and viewing translations with documentation links", async () => {
  const html = await renderMessages([
    {
      ...message,
      authorKind: "ai",
      body: "Original **instructions**",
      publishedBody:
        "Open **Settings**.\n\n1. Choose *Employees*.\n2. Select `Add employee`.\n\n[Read the guide](https://help.example.com/team)\n\n```js\nconst team = [];\n```",
      renditions: [
        {
          locale: "en-GB",
          provider: "fixture",
          sourceHash: "fixture",
          createdAt: new Date(0).toISOString(),
          text: "Translated **instructions**",
        },
      ],
    },
  ]);
  expect(html).toContain("<strong>Settings</strong>");
  expect(html).toContain("<ol>");
  expect(html).toContain("<em>Employees</em>");
  expect(html).toContain("<code>Add employee</code>");
  expect(html).toContain('href="https://help.example.com/team"');
  expect(html).toContain('target="_blank" rel="noopener noreferrer"');
  expect(html).toContain('class="language-js"');
  expect(html).toContain("<strong>instructions</strong>");
  expect(html).not.toContain("**instructions**");
});

it.each(["user", "admin", "system"] as const)(
  "renders %s Markdown without loading images or executing HTML and unsafe links",
  async (authorKind) => {
    const html = await renderMessages([
      {
        ...message,
        authorKind,
        body: "**Safe**\nA second line.\n\n[Guide](https://help.example.com/team)\n\n[Unsafe](javascript:alert%281%29)\n\n![Tracking](https://tracker.example.com/pixel.png)\n\n<script>alert(1)</script>",
      },
    ]);
    expect(html).toContain("<strong>Safe</strong>\nA second line.");
    expect(html).toContain('href="https://help.example.com/team"');
    expect(html).not.toContain('href="javascript:');
    expect(html).not.toContain('href=""');
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<img");
    expect(html).not.toContain("tracker.example.com");
  }
);

it("hides Markdown bodies, originals and viewing translations after redaction", async () => {
  const html = await renderMessages([
    {
      ...message,
      redactedAt: new Date(0),
      body: "Original **private**",
      publishedBody: "Published **private**",
      renditions: [
        {
          locale: "en-GB",
          provider: "fixture",
          sourceHash: "fixture",
          createdAt: new Date(0).toISOString(),
          text: "Translated **private**",
        },
      ],
    },
  ]);
  expect(html).toContain("redacted");
  expect(html).not.toContain("private");
  expect(html).not.toContain("<details");
});
