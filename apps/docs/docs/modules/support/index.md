---
sidebar_position: 17
---

# Support module

`SupportModule` is an omittable Core Module for private Support Cases owned by a User or Guest support requester. It supplies a platform-admin Support desk, reusable web widget, complete versioned JSON/OpenAPI and tRPC operations, optional translation/documentation AI, publication-based reporting and three-face CSAT. It does not use Conversation/Mastra Memory for support history.

## Composition

Register Auth, File, Tag and Workflow before Support in the app's explicit module array. Workflow requires Redis. Omit Support to exclude the feature; AI is optional and human support still uses the required Workflow infrastructure. Re-export every table from `support.db` in the app schema, include Tag tables, and generate/apply the app's additive migration before booting the module.

```ts
import { SupportModule } from "@m5kdev/backend/modules/support/support.module";
import * as supportTables from "@m5kdev/backend/modules/support/support.db";

// Add to createBackendApp(config, [...]) with Auth/File/Tag/Workflow composed:
new SupportModule({ maxAttachments: 5, maxFileBytes: 10 * 1024 * 1024 });
// schema.ts: export * from "@m5kdev/backend/modules/support/support.db";
```

Support grants default to ordinary Users reading/writing their own Cases and platform admins reading/writing/publishing/redacting all Cases. Organization roles and assignment do not confer access. Pass app-specific `grants` explicitly. Shared Support Tags use `scope: "support"`; ordinary owner-filtered Tag operations do not expose them.

## React integration

Mount the widget in the existing signed-in layout, under the app's Auth, tRPC/query, i18n, Router/nuqs and ServerEvent providers. Keep that shell mounted across navigation; do not create a second router or query provider just for Support.

```tsx
import { Outlet, useMatch } from "react-router";
import { SupportWidget } from "@m5kdev/web-ui/modules/support/components/SupportWidget";

export function SignedInLayout() {
  const desk = useMatch("/admin/support");
  return (
    <>
      <Outlet />
      <SupportWidget source="customer-web" hidden={!!desk} />
    </>
  );
}
```

The optional `hidden` prop hides the widget and pauses its queries on the desk. Its drafts and staged files stay available when the user returns.

In the app's existing protected route tree, extend its existing admin router call:

```tsx
import { Headset } from "lucide-react";
import { Route, Routes } from "react-router";
import { useTranslation } from "react-i18next";
import { AuthUtilityProtectedRoutes as ProtectedRoutes } from "@m5kdev/web-ui/modules/auth/components/AuthUtilityProtectedRoutes";
import { AuthAdminRouter } from "@m5kdev/web-ui/modules/auth/components/AuthAdminRouter";
import { SupportAdminRouter } from "@m5kdev/web-ui/modules/support/components/SupportAdminRouter";

export function AppRouter() {
  const { t } = useTranslation("web-ui");
  return (
    <Routes>
      <Route element={<ProtectedRoutes><SignedInLayout /></ProtectedRoutes>}>
        {/* Keep the app's existing protected routes here. */}
        {AuthAdminRouter({
          extraLinks: [{ to: "/admin/support", label: t("support.desk"), icon: <Headset /> }],
          extraRoutes: SupportAdminRouter({ source: "admin-web" }),
        })}
      </Route>
    </Routes>
  );
}
```

The factory returns Route elements; include its result in the route tree with `{AuthAdminRouter(...)}` rather than rendering it as an unrelated provider. The desk checks the platform role; services enforce grants independently. `source` defaults to `web` on `SupportWidget`, `SupportPanel` and `SupportAdminRouter`, so existing composition continues to work.

Customers start a chat with a message. The admin route opens a global inbox with Open, Resolved and All views. The list shows requester names and previews of published public messages. The composer accepts typed replies, private staff notes and file uploads in existing conversations.

For a custom framework React screen, use `useSupport(false, true, { source: "embedded-web" })` from `@m5kdev/frontend/modules/support/hooks/useSupport`. Its third argument configures the client source for new Cases and later messages; the second controls whether active transcript/list queries run. The hook retains request IDs and exact failed payloads for retry. The query provider isolates caches by User/session/role and clears an injected client when that scope changes; custom identity flows must supply an appropriate `cacheScope`.

Kernel SSE supplies minimal change hints; HTTP remains authoritative after missed hints or reconnect. No additional global provider or WebSocket transport is installed.

## Apps outside the framework, including React Native

An independent React Native, native, web or other app can use this backend without installing the framework's frontend, React hooks, UI or tRPC client. It uses HTTPS/JSON with either an existing backend User session or an explicitly configured Guest support requester. A separate app's unrelated login token is not automatically a backend User session, and Organization membership is not required for Support.

The API root is `/api/v1/support`. Fetch its authenticated `/openapi.json` for the complete current contract. All operations used by the widget/desk are available: Cases, messages, history/change sync, receipts, Files, human handoff, language, feedback and the admin-only operations. `createSupportTRPC` shares the same service/schema implementation with these HTTP routes.

Use the [standalone client walkthrough](./standalone-clients.md) for a complete plain-fetch sign-in, send, receive and reconnect flow, with no framework frontend imports. Starter also publishes a consumer-facing Support API guide. The repository's `scripts/support-native-reference.mjs` is a runnable plain-JavaScript client; a third factory argument such as `{ source: "react-native" }` supplies a default source for `createCase`/`sendMessage`, which individual messages may override. Its token is in memory for demonstration; a mobile app should restore/store signed sessions through its own secure-storage adapter.

Signed-in clients use signed Better Auth bearer User sessions. Native clients sign in with ordinary User credentials, store `set-auth-token`, and send `Authorization: Bearer …`. Session expiry/logout/revocation remain Better Auth concerns. No React Native widget or Expo-specific login UI is required or supplied. Independent browser clients may use session cookies with `credentials: "include"`; their actual origin must be configured in the backend's trusted origins and CORS. Browser code cannot set its own Origin header. Native clients may send the configured API origin as shown in the reference client. Browser JavaScript that reads `set-auth-token` additionally needs that response header exposed by the backend's CORS configuration; the normal cookie flow does not.

For manifests larger than the Kernel JSON default, configure `json: defaults => ({ ...defaults, limit: "5mb" })` at the app root. Starter includes this when Support is selected.

For a provider-independent guest mobile screen, use the [Expo Support component](./expo-clients.md). It retains device-local credentials through a caller-supplied storage adapter and pauses synchronization when the screen is inactive.

## Message source

`createCase` and `sendMessage` accept optional `source`, for example `web`, `react-native`, `ios`, `android` or `partner-app`. On creation it applies to the opening Support Message. Each later message supplies its own source, so one Case can continue across devices. History and change-sync messages expose the stored `source`, and the Support desk shows it alongside each message.

Use a stable client label: 1–64 characters, starting with an ASCII letter/digit and containing only ASCII letters, digits, `.`, `_`, `:` or `-`. Omitted sources and historical messages use `unknown`; new AI-generated messages use `ai`. The label is self-reported metadata, not verified platform identity, authorization, or authenticated authorship. Do not put tokens, personal data or device/user identifiers in it. `authorKind` and `authorUserId` remain server-controlled. This is still the in-app communication channel; source labels do not enable email or another transport.

Source is immutable with the accepted message and is part of idempotency: retain it together with the request ID/body across retries; changing it under the same ID conflicts. Omitting the optional argument preserves the previous request shape. Redaction clears the source, and staff Purge clears it from retained staff-authored messages along with identity links.

## Guest support without a local User

Enable guest intake explicitly when an external product cannot authenticate its
customers as local Users. Keep the signed-in widget and API for existing Users.
Guest Cases share the same Support desk, lifecycle, AI/translation and attachment
rules. Desk rows distinguish the product and **unverified** guest contact details.

```ts
new SupportModule({
  guest: {
    products: {
      nospoilers: {
        experienceId: "nospoilers",
        allowedOrigins: ["https://app.nospoilers.ai"],
      },
    },
    sessionDays: 30,
    maxSessionsPerHour: 100,
    maxSessionsPerClientHour: 10,
  },
  // Retain the application's other Support configuration.
});
```

The product key selects `/api/v1/support/guest/nospoilers`; the configured
Experience selects documentation. Publish the appropriate entries in the active
documentation manifest. There is no cross-Experience documentation fallback.
An email, external ID or message `source` never authorizes transcript access.

For an external browser, allow guest preflight to reach the guest router while
preserving the Kernel's CORS defaults elsewhere. The `createBackendApp` CORS mapper
accepts a request delegate:

```ts
cors: (defaults) => (request, callback) => {
  callback(null, request.url?.startsWith("/api/v1/support/guest/")
    ? { ...defaults, origin: false, preflightContinue: true }
    : defaults);
},
```

The guest router enforces its configured product Origins and sends guest CORS
headers. Native clients may omit Origin. Do not add the external product to Auth
trusted origins merely to enable guest support. Intake uses shared global and
per-client hourly session allowances, independently of AI/translation limits.

Re-export the new `supportGuests` table with all Support tables. Existing Support
installations need the additive requester-column migration generated by their
normal app command before running the new server/workers. Review the change
against existing User-owned rows; do not hand-write migration SQL or copy Starter
migration history. Consumer code must handle a guest Case's nullable `userId` and
its `guestId`, rather than treating every requester as a User.

See the [guest plain-fetch walkthrough](./standalone-clients.md#guest-device-local-support)
for session persistence, requests and recovery. Guest tokens provide device-local
access only: they expire, and email cannot recover or merge history.

## Optional automation

Automation defaults off. Configure either typed `translation`/`assistant` provider ports, or `models` backed by the optional registered AI module:

```ts
new SupportModule({
  models: {
    assistant: {
      model: "your-configured-model",
      maxSteps: 6,
      search: {
        embeddingModel: "your-multilingual-embedding-model",
        indexName: "mastra_support_docs",
        maxNewChunks: 256,
      },
    },
    translation: { model: "your-configured-model", languages: ["en", "en-GB", "pl"] },
  },
  documentation: {
    applicationVersion: "1.0.0",
    allowedOrigins: ["https://help.example.com"],
    manifestPath: "./documentation/support-manifest.json",
  },
});
```

The built-in assistant uses `AIService.agentObject` to run a managed Mastra Agent. Review its instructions, model policy, tool descriptions and output schema together in `support-answer.prompt.ts`. Translation and locale detection use `AIService.generateObject`. The AI service records provider-reported tokens and USD for the trusted requester or organization. Support reserves each additional Agent step against its own limits.

The assistant uses two native tools,
`searchDocumentation` and `readDocumentation`. It can reformulate a question
before answering. No MCP server or second documentation site is required.
Register `AIModule` with `vectorStore: {}` (or an explicitly owned `PgVector`),
using a runtime PostgreSQL connection. Provision the index **once through the
administrative direct connection**, before starting workers:

```ts
import { PgVector } from "@mastra/pg";

const vectors = new PgVector({
  id: "support-provisioner",
  connectionString: process.env.DATABASE_DIRECT_URL!,
  schemaName: "vectors",
});
try {
  await vectors.createIndex({
    indexName: "mastra_support_docs",
    dimension: 1536, // Must match the selected embedding model.
    metric: "cosine",
    metadataIndexes: ["embeddingModel", "sourceKey"],
  });
} finally {
  await vectors.disconnect();
}
```

This is Mastra-owned vector storage, separate from app Drizzle tables. Runtime
never creates an index. Match `schemaName` to `AIModule.vectorStore`; use a new
index when changing embedding dimensions. Missing storage fails configuration
or indexing visibly. Public documentation is divided into overlapping sections;
unchanged content reuses persisted embeddings across releases and restarts.
`maxNewChunks` is the explicit indexing allowance per refresh; an over-budget
refresh makes no embedding requests. Batches contain at most 32 new sections,
with no SDK retries. A corpus has at most 4096 sections. Each answer permits at
most three search embeddings, six reads and `maxSteps` model requests. Embedding
requests are separate from the generation-call allowances below. The embedding
model must support the app's languages; verify retrieval with representative
questions before enabling hosted use.

When upgrading an existing model-backed assistant, add `assistant.search` and
configure/provision the vector store before deploying. Full steps:
[Support documentation search in 0.48.0](/guides/v0.48.0-support-documentation-search-migration). Custom assistant providers
receive `documentation.search(query)` and `documentation.read(documentId, offset)`
instead of a preselected `sources` array. Use `reserveStep()` **before** every
additional model request; the first request is already reserved. Custom providers
may supply `documentation.search` in `SupportConfig`; without it, their tool
catalogue lists the bounded approved document set. Model-backed assistants always
use semantic search. Existing human support and translation configuration is
unchanged. No app-table migration or new dependency is required.

Model names are app-owned; this example chooses no provider or allowance. Before enabling a feature in Support settings, configure explicit monthly calls, daily calls per User, input/output character limits, concurrency, attempts (1–3) and timeout. Reservations persist before each model step, including failures and abandoned worker leases; one answer can consume several calls. The built-in AI adapters disable hidden SDK/service retries and honour abort signals. Custom providers must honour the supplied signal and reserve additional steps. Human messaging remains available after exhaustion. Counts/characters are operating caps, not a promised currency ceiling; set provider-side billing controls separately where needed.

Support messages are Markdown strings. The built-in assistant formats answers with paragraphs, steps, emphasis and code, and includes descriptive links to retrieved public documentation where possible. Inline links and `citations` use only canonical URLs returned by its documentation tools. Custom assistant providers should follow the same output contract; translation providers must preserve Markdown structure and link destinations. The web widget and Support desk render Markdown in message bodies, originals and viewing translations, with raw HTML escaped, unsafe link schemes blocked and inline images disabled. Independent clients must implement equivalent rendering; see [standalone clients](./standalone-clients.md#render-markdown-safely).

Workflow processes persisted work intents and recovers them periodically. Publication rechecks source hash, handling epoch, User lifecycle generation, current staff authorization and active corpus. Human requests and public staff replies take over immediately. Reopening preserves human control. Admins resolve Cases in the Support desk. Support appends an invitation to each published AI answer asking the requester to reply OK to close the Case. Applications can translate the invitation with the backend i18n key `support.resolutionInvitation`, keeping the literal OK. A text-only OK or Okay confirms that offer while it remains the latest public message in the same handling epoch. The maintenance job also resolves open, unsnoozed Cases after the configured `inactivityDays` (1–365, default 7). Replies reopen resolved Cases.

Support settings expose `aiHandoffMessages`, a locale-to-text map for automatic AI-to-human handoff notices. Platform admins can edit one multiline field per configured app locale in the Support desk, or save the map through the settings API. Values are trimmed, non-empty and limited to 2,000 characters; keys must be configured app locales. Existing settings need no migration. Omitted maps preserve existing overrides, while an explicit empty map clears them. Selection follows the Case's support override, detected language, or UI locale: exact locale (normalising case and underscores), base language, configured fallback locale, then built-in Polish or English. Each automatic handoff transaction publishes one public System message and leaves the Case open, waiting on support. Missing documentation, unsupported answers, exhausted allowances and terminal provider failures share this path. Retries and subsequent human-handled messages do not repeat it. Human takeover, closed/banned requesters and revoked requester permissions do not publish a failure notice. System notices do not satisfy response clocks, make feedback eligible, or offer OK resolution. Normal history/change polling and unread notifications deliver the persisted text without a model or translation call.

Incoming originals publish immediately. Translation preserves authored originals, exact published text and provider/source provenance. Outbound failures hold publication; retries, explicit send-original and optional previews are separate operations. Notes and their derivatives stay internal.

## Documentation releases

`writeSupportDocumentationPart` runs after a public Docusaurus locale build. `combineSupportDocumentationParts` runs after all locales, producing one versioned `support-manifest.json` with application compatibility, locale/Experience, canonical URLs, plain rendered article text and SHA-256 hashes. The Starter integrates both. The exporter consumes built public help, not framework engineering docs or arbitrary websites. Its lifecycle follows the [Docusaurus postBuild API](https://docusaurus.io/docs/api/plugin-methods/lifecycle-apis).

Configure a local release manifest path, or stage the exported manifest through the admin API after deploying documentation. Server-hosted Starter help is copied beside the backend. Landing/standalone help does not imply that the backend has that file: supply `SUPPORT_DOCUMENTATION_MANIFEST` via the app's deployment artifact, or upload the complete manifest through Support. Keep application compatibility and canonical origins aligned with the release.

Workflow validates and indexes a complete release before activation. A bad refresh exposes a failed status and preserves the previous still-authorized compatible corpus. Failed semantic indexing stays stopped during background sweeps. After correcting the provider/storage/allowance issue, an authenticated administrator can stage the same manifest again to resume missing sections; completed embeddings are reused. Restaging never revives a withdrawn release. Withdrawal removes retrieval eligibility. Support fixes the active application release, Experience and locale/fallback on the server. Tools cannot override that scope or fetch arbitrary URLs. Only sources actually returned by successful tools authorize citations. Keyword matches supplement semantic ranking; an empty first search never prevents the agent from searching again. Complete replies cite those canonical URLs; unsupported answers hand off with an explicit human-handling notice in the widget. Provider judgments are not a proof of factual correctness, so retain synthetic groundedness/isolation evaluations when changing prompts/models.

## Files and privacy

Support reserves personal File uploads, verifies bounded actual bytes/type, then rotates them to an immutable sealed key. Initial types are JPEG/PNG/WebP, PDF and text/logs, with defaults of five Files per message and 10 MiB each. A Case-authorized trusted File seam issues short-lived downloads without proxying response bytes; generic File endpoints cannot bypass it. Note Files remain staff-only.

Redaction scrubs originals/renditions/citations, records an audit reason and publishes a tombstone. It revokes new access and physically deletes issued-download targets. Cleanup stays pending while an issued upload authorization could recreate its source; the durable sweep retries after expiry. Immediate Purge can return a retryable conflict rather than falsely finish that cleanup.

Support explicitly registers an Auth User lifecycle participant. Close/Restore cancel work and advance handling epochs; Auth's monotonic lifecycle generation also fences work created before a temporary module omission. Staff retain grace-period access. Requester Purge removes owned Cases and derivatives. Staff Purge preserves another requester's published business replies/Files and non-identifying resolution facts, while erasing private/unsent content, audit reasons, source labels and staff identity links. Keep Support composed while retained Support data needs lifecycle cleanup; removing a module from an already populated installation requires an app data migration.

Resolved history has no default expiry. Optional `retentionDays` removes old resolved Cases through the same cleanup path. Retained-data reports change after Purge; permanent anonymized analytics and legal-hold tooling are not supplied.

## Reporting limits

Calendar-time clocks start from customer-visible publication. First-human response includes earlier AI time; handoff wait is separate; consecutive User messages preserve outstanding demand. Notes, previews and failed/pending translations do not count as replies. Resolution cycles, elapsed lifetime and accumulated unresolved time remain distinct.

The initial overview has live queue counts/oldest unanswered and a bounded cohort of Cases created in the selected 30-day default/90-day maximum window. A 500-Case cap is explicitly reported; narrow the cohort when partial. It shows median/p95/sample/unanswered counts and happy/all CSAT separated by human/AI. It does not infer active handle time, occupancy, business-hours performance or an SLA that was never configured.

The native reference includes the API Origin header so fetch implementations that send browser metadata also satisfy the Better Auth origin check. Keep the returned signed bearer session in platform secure storage.
