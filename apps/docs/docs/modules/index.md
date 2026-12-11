# Module reference

Choose the capability you want to add. For a server module, its page names the class to register, its dependencies and the operations your app can call.

## Core Modules

These ship in `@m5kdev/backend`. Add their instances to your
[`createBackendApp` module array](../packages/backend.md#register-a-module).

| Module | What you can build |
| --- | --- |
| [Auth](/modules/auth) | Sign-in, invitations, organization membership and account settings |
| [Billing](/modules/billing) | A Stripe checkout, subscription settings and plan-based access |
| [Email](/modules/email) | Branded transactional emails and local previews |
| [Notifications](/modules/notification) | A member inbox with optional delayed push and email |
| [Support](/modules/support) | Private conversations with a support desk, on the web or in native apps |
| [Files](/modules/file) | Uploads, private downloads and durable file references |
| [AI](/modules/ai) | Structured generation, agent conversations and usage allowances |
| [Workflow](/modules/workflow) | Background jobs and schedules with persisted status |
| [Tags](/modules/tag) | Labels shared across resources |
| [Recurrence](/modules/recurrence) | Recurring schedules and editable rules |
| [Connection](/modules/connect) | Linked third-party accounts for provider API access |
| [Inbound callbacks](/modules/webhook) | A one-time URL for an external service to deliver a result |
| [McpModule](/modules/mcp) | Selected tRPC procedures served as tools to MCP clients |

## Kernel infrastructure

These APIs are available to app code through the Kernel. Import them directly.

| API | Use it to |
| --- | --- |
| [Base](./base/index.md) | Define a module, service, repository, actor or permission check |
| [Query helpers](./utils/index.md) | Apply a validated query to Drizzle |
| [Server events](./server-events/index.md) | Refresh a connected web client when a background job finishes |

## Optional Backend Modules

[Clay](./clay/index.md), [Docx](./docx/index.md), [PDF](./pdf/index.md),
[Social](./social/index.md) and [Video](./video/index.md) each ship in their
own package. Add a matching catalog pin and register the module in the same
array as a Core Module. [Optional package names](../packages/index.md#optional-backend-modules)

## Shared contracts and client APIs

Use the [app shell](./app/index.md) to connect the router and providers.
[List schemas](./schemas/index.md) and [table hooks](./table/index.md) connect
a collection to the screen. For long-running work, see
[operation status](./operations/index.md). For media processing, see
[temporary storage](./uploads/index.md).
