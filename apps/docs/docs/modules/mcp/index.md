---
sidebar_label: MCP tools
---

# Expose a tRPC procedure as an MCP tool

An MCP client can discover and call selected procedures over HTTP. The procedure keeps its existing validation, service permissions and organization scope.

## Make a tool available

Enable the `mcp` feature when scaffolding, or add `McpModule` and its tables
to an app with Auth. On a procedure you want to expose, add a unique tool
name and a description that tells the client when to call it. Here
`procedure` is the app’s organization procedure:

```ts
list: procedure
  .meta({
    mcp: {
      name: "list-posts",
      description:
        "List posts in an Organization. Call list-organizations first to learn organizationId values, then pass one as organizationId.",
    },
  })
  .input(postSchemas.input.list)
  .output(postSchemas.output.list)
  .query(async ({ ctx, input }) => handleTRPCResult(await postsService.list(input ?? {}, ctx))),
```

A client connects to `/mcp`, signs in through Better Auth MCP OAuth and
selects allowed organizations at consent. Call `list-organizations` first,
then pass a returned `organizationId` to `list-posts`. The response follows
the same output schema as the tRPC query.

## Register MCP in an existing app {#registration}

```ts
import { createBackendApp } from "@m5kdev/backend/app";
import { McpModule } from "@m5kdev/backend/modules/mcp/mcp.module";

createBackendApp(config, [new EmailModule(templates), new AuthModule(), new McpModule()]);
```

Compose App schema with MCP allowlist rows **and** Auth OAuth/JWKS tables:

```ts
export {
  jwks,
  oauthAccessTokens,
  oauthClientAssertions,
  oauthClientResources,
  oauthClients,
  oauthConsents,
  oauthRefreshTokens,
  oauthResources,
} from "@m5kdev/backend/modules/auth/auth.oauth.db";
export { mcpAllowlistEntries } from "@m5kdev/backend/modules/mcp/mcp.db";
```

Pass the Kernel `mcp` factory argument through to `createBetterAuth`. The Kernel
sets it only when McpModule is in the modules array; omit the module and MCP
OAuth plugins stay off.

After adding the tables, generate and apply Drizzle migrations in the app
(`drizzle:generate` then `drizzle:migrate`). Do not hand-edit SQL.

## Authenticate and consent {#better-auth-mcp-oauth-vs-api-keys}

MCP uses OAuth for the API origin's `/mcp` resource. Browser login uses the
existing `/login` page and `/consent` records the MCP allowlist for this
client and user. Changing the list requires re-consent. A user can select
zero organizations or use different lists for different clients. API keys
remain a separate way to call tRPC over HTTP.

Organization tools require both an allowlisted id and live membership.
The procedure derives its actor from that id and the authenticated user.
Resource Grants and any required Capabilities still apply. The
`list-organizations` tool name is reserved. User-scoped tools do not take an
organization id. Omit the module to disable the MCP OAuth integration and HTTP endpoint.

## Declare scope on the procedure {#declaring-mcp-tools}

Whether a tool is Organization-, User-, or Admin-scoped follows the procedure
builder that created it — `organizationProcedure`, `userProcedure`, and
`adminProcedure` stamp `meta.actorScope`, so the adapter never guesses scope.
`organizationProcedure` adds optional `organizationId` to caller input for you;
do not add it by hand on each shared Zod schema, and do not add it to
`userProcedure` or `adminProcedure`. Starter Posts marks only `list-posts` and
`create-post`; update/publish/delete stay webapp-only unless you opt them in.

To expose a User tool with arguments, declare those fields on the procedure.
For example, look up a note owned by the signed-in user.

```ts
read: methods.userProcedure
  .meta({ mcp: { name: "read-note", description: "Read one of my notes" } })
  .input(z.object({ noteId: z.string().min(1) }))
  .query(({ input, ctx }) => notes.read(input.noteId, ctx))
```

Here `methods` supplies the tRPC builders and `notes` checks ownership.
The client sees a required `noteId` in `tools/list`. Calling `read-note` with
`{ "noteId": "n1" }` passes that ID to the procedure without requiring
an Organization. Admin tools also keep their declared input fields. For both
scopes, the HTTP adapter passes declared arguments to tRPC so input validation,
defaults and transformations run once. A custom invoker that replaces tRPC
must validate the arguments itself.

## Resolve the organization {#organizationid-on-org-scoped-tools}

Organization-scoped tools advertise `organizationId` as required in their tool
schema. Resolution order: input `organizationId` when present (it wins over the
session active Organization and over an existing Actor) → else the session
active Organization → else an OrganizationActor already on the call
(Workflow jobs / internal) → else 400 Bad Request. When named from input or
session, a live Membership builds the OrganizationActor; a missing Membership
is forbidden/not-found, not 400. `organizationId` is stripped before `handle`,
so handlers and Grants read the Organization from `ctx.actor` only — attribute
org-scoped writes from `ctx.actor` (not `session.activeOrganizationId`).
User-scoped tools take no `organizationId` and skip the allowlist; Admin tools
run as AdminActor and skip both.

## Filter tools by capability {#capability-requirements-and-discovery}

Add `requiredCapabilities` alongside `mcp` on an Organization procedure:

```ts
publish: organizationProcedure
  .meta({
    requiredCapabilities: ["typeorb.publish"],
    mcp: { name: "publish-post", description: "Publish a post in an Organization." },
  })
  .input(publishInput)
  .mutation(async ({ ctx, input }) => handleTRPCResult(await service.publish(input, ctx))),
```

When Billing is registered, tRPC checks every listed Capability after resolving
the live OrganizationActor and before running the handler. Keep the service's
Entitlement and Grant checks: jobs and internal calls still need them. Capability
requirements belong on Organization procedures; declaring them on a User or
Admin tool fails catalog collection.

MCP filters its catalog for each authenticated `tools/list` request. A requirement-bearing tool
appears only if **one** Organization on this OAuth client's allowlist, with a live
Membership for this User, has **all** its required Capabilities. Capabilities are
never combined across Organizations. Closed Organizations, left Memberships,
and pending invitations do not contribute access. Empty eligible lists hide all
requirement-bearing tools. Tools without requirements keep their behavior;
Grants do not filter discovery.

A visible tool can still be denied for the `organizationId` passed in a call.
Every invocation, including a cached tool hidden from current discovery, runs
the guarded tRPC procedure for that Organization and returns its Entitlement
denial when access has been revoked. Later discovery requests reevaluate access.
Filtering discovery does not remove invocation handlers, and a Billing discovery
failure does not block tools without Capability requirements. Billing lookup failures fail the request instead of advertising
an allowed catalog. The tRPC router and client types remain static.

Apps omitting Billing remain Grant-only, including MCP discovery. Direct HTTP
adapter composition can supply `listTools` to resolve the current caller's
catalog; `McpModule` supplies it automatically using `McpService.listAvailableToolNames`
and the Billing checker injected by `createBackendApp`. Direct `createTRPCMethods`
composition passes `requireEntitlements: (actor, keys) => billing.requireAll(actor, keys)`.
The HTTP adapters retain their static `tools` option for direct compositions
that do not filter discovery.

## Test a tool with a connected client {#http}

After consent, open the tool list and call `list-organizations` with an empty
object. Pick an id from the response and call `list-posts` with that id,
`page: 1` and `limit: 10`. Expect the same `rows` and `total` as the app's
Posts list for that organization.

An empty organization list means the client has no eligible memberships.
Check consent for this client and the current user's membership. If a
particular tool is missing, check its required capabilities.

<span id="direct-http-adapter-composition" />

[MCP API reference](./api.md) covers consent, discovery and the HTTP adapter.
