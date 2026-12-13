# Module reference

Choose a guide to build a feature. Open its API reference to look up an
input, return value, default or permission.

## Core Modules

These modules ship in `@m5kdev/backend`. Add the ones your app needs to the
[backend module array](../packages/backend.md#register-a-module).

| Guide | Task | API reference |
| --- | --- | --- |
| [Auth](./auth/index.md) | Sign-in, invitations, organization membership and account settings | [Auth API](./auth/api.md) |
| [Billing](./billing/index.md) | A Stripe checkout, subscription settings and plan-based access | [Billing API](./billing/api.md) |
| [Email](./email/index.md) | Branded transactional emails and local previews | [Email API](./email/api.md) |
| [Notifications](./notification/index.md) | A member inbox with optional delayed push and email | [Notifications API](./notification/api.md) |
| [Support](./support/index.md) | Private conversations with a support desk, on the web or in native apps | [Support API](./support/api.md) |
| [Files](./file/index.md) | Uploads, private downloads and durable file references | [Files API](./file/api.md) |
| [AI](./ai/index.md) | Structured generation, agent conversations and usage allowances | [AI API](./ai/api.md) |
| [Connections](./connect/index.md) | Linked third-party accounts for provider API access | [Connections API](./connect/api.md) |
| [MCP tools](./mcp/index.md) | Selected tRPC procedures served as tools to MCP clients | [MCP tools API](./mcp/api.md) |
| [Recurrence](./recurrence/index.md) | Recurring schedules and editable rules | [Recurrence API](./recurrence/api.md) |
| [Tags](./tag/index.md) | Labels shared across resources | [Tags API](./tag/api.md) |
| [Inbound callbacks](./webhook/index.md) | A one-time URL for an external service to deliver a result | [Inbound callbacks API](./webhook/api.md) |
| [Workflow](./workflow/index.md) | Background jobs and schedules with persisted status | [Workflow API](./workflow/api.md) |

## Kernel infrastructure and client APIs {#kernel-infrastructure}

<span id="shared-contracts-and-client-apis" />

Import Kernel helpers, shared schemas and client hooks directly. Operation
status and temporary storage use the APIs of the modules that own the work.

| Guide | Task | API reference |
| --- | --- | --- |
| [Module composition](./base/index.md) | Compose modules, authorize a service call and return a Result | [Module composition API](./base/api.md) |
| [App shell](./app/index.md) | Connect providers, resolve a product domain and apply its theme | [App shell API](./app/api.md) |
| [Tables](./table/index.md) | Add shareable search, sorting and pagination to a list | [Tables API](./table/api.md) |
| [List schemas](./schemas/index.md) | Validate a list request or build a nested Match query | [List schemas API](./schemas/api.md) |
| [Query helpers](./utils/index.md) | Build Drizzle conditions for a custom repository query | [Query helpers API](./utils/api.md) |
| [Server events](./server-events/index.md) | Refresh connected clients after a worker finishes | [Server events API](./server-events/api.md) |
| [Operation status](./operations/index.md) | Read the status and result of a queued job | [Operation status API](./operations/api.md) |
| [Temporary storage](./uploads/index.md) | Move a temporary media file into durable storage | [Temporary storage API](./uploads/api.md) |

## Optional Backend Modules

Add a [catalog pin](../packages/index.md#optional-backend-modules) for the
package and register its module alongside the Core Modules.

| Guide | Task | API reference |
| --- | --- | --- |
| [Clay](./clay/index.md) | Enrich a row and wait for the result | [Clay API](./clay/api.md) |
| [Word documents](./docx/index.md) | Convert a Word document to Markdown | [Word documents API](./docx/api.md) |
| [PDF](./pdf/index.md) | Extract text from a readable PDF URL | [PDF API](./pdf/api.md) |
| [Social publishing](./social/index.md) | Publish to a linked provider account | [Social publishing API](./social/api.md) |
| [Video](./video/index.md) | Trim a clip or export an audio track | [Video API](./video/api.md) |
