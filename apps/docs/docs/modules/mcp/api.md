---
sidebar_label: API reference
---

# MCP API reference

[Expose a procedure](./index.md#declaring-mcp-tools) by adding `meta.mcp`
with a unique `name` and a `description`. The procedure supplies input and
output schemas, actor scope and service authorization. Add
`meta.requiredCapabilities` only to organization procedures.

## Consent and discovery

| Procedure | Input | Result |
| --- | --- | --- |
| `mcp.listConsentOrganizations` | Signed-in browser session, `{ oauthClientId }` | Array of `{ id, name, allowlisted }` for the consent screen. |
| `mcp.replaceConsentAllowlist` | Same session, `{ oauthClientId, organizationIds }` | No value. Saves the selected live memberships. An empty array clears this client's selection. |
| `mcp.listOrganizations` | Exposed to an authenticated MCP client as `list-organizations` with no arguments | Array of `{ id, name, organizationRole }`. A call without an OAuth client id has no matching allowlist. |

Use an id from `list-organizations` as the required `organizationId` argument
of an organization tool. Discovery can show a tool when one eligible organization
has all required capabilities. The selected organization is checked again on use.

## HTTP endpoint {#http}

McpModule mounts `POST /mcp` only (streamable HTTP). The MCP TypeScript SDK
serves `2025-11-25` in **stateless** legacy mode so Cursor can initialize, and
still accepts `2026-07-28`. `GET /mcp` is the baked SPA when configured, not an
MCP transport — do not add SSE. Origin
`/.well-known/oauth-protected-resource` /
`/.well-known/oauth-authorization-server` let MCP clients discover Auth
mounted at `/api/auth/*`. Authorization-server metadata is at the issuer-suffixed
path `/.well-known/oauth-authorization-server/api/auth`. That document advertises
CIMD (`client_id_metadata_document_supported`) and, for clients such as Cursor
that still require RFC 7591, DCR (`registration_endpoint` →
`/api/auth/oauth2/register`).

## Compose the HTTP adapter directly {#direct-http-adapter-composition}

`createMcpExpressHandler` and `mountMcpHttp` accept an explicit canonical `issuer`.
Supply it when Auth uses dynamic domain-local base URLs; its origin can differ
from the MCP protected `resource` origin. Dynamic composition fails early without
it. Kernel wiring supplies the canonical Auth issuer automatically. A resolved
static Better Auth baseURL, including a supported custom path, retains precedence.
The adapter never infers issuer from resource origin and still verifies signatures,
issuer, audience and expiry using the canonical JWKS endpoint.
