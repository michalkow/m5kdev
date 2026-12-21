# m5kdev

Opinionated TypeScript stack for AI SaaS apps. This file is the domain glossary: what each term *is*. Stack vendors and durable shape belong here ([ADR-0001](docs/adr/0001-glossary-names-stack-vendors.md)); layer rules live in `AGENTS.md`.

## Language

### Tenancy

**Organization**:
The default tenancy unit. Signup creates one; single-user products keep it invisible in the UI. A Closed Organization cannot be used. A User may have no live Organization after theirs are Closed.
_Avoid_: Workspace, tenant, account, company, Team (not a 1.0 tenancy unit; [ADR-0011](docs/adr/0011-no-team-at-1.0.md))

**Membership**:
A durable `members` row in an Organization. Invite creates it before a User exists (`userId` unset; email and name snapshots). Accept attaches that User to the same row. Leave, invite cancel, invite expiry, User Close of a non-Owner seat, and Organization Close of non-Owner seats and pending invites soft-delete it; rejoin or re-invite revives it so MemberId stays stable. The Owner Membership stays until the Organization is Purged, even if that Owner User is Closed. Restore does not revive left Memberships. An Organization has exactly one Owner. The Owner cannot leave; they Close the Organization, or a User-role `admin` transfers Owner first.
_Avoid_: OrgUser, OrganizationUser; a second live row for the same person in the same Organization; using "member" to mean only the default role name; treating Invitation as the Membership; a second Owner; org self-service granting or transferring Owner; Seat (that is Seat billing)

**Member**:
The Membership principal used to attribute and authorize org-scoped assets, including invited Memberships that do not yet have a User.
_Avoid_: User (when you mean the membership), author, owner (when you mean the membership row), Invitation

**MemberId**:
The Membership id stamped on org-scoped rows. In organization context, `"own"` grants compare this field, not UserId.
_Avoid_: authorMemberId, createdBy; UserId as the org ownership key

**User**:
The global Better Auth identity. Owns personal resources that are not org tenancy. A Closed User cannot sign in.
_Avoid_: Account, Customer, Client, Member

**Closed**:
A User or Organization in the restorable lockout state. A Closed User cannot sign in. A Closed Organization cannot be used. Only an AdminActor Restores, and only before Purge. See [ADR-0031](docs/adr/0031-close-restore-purge.md).
_Avoid_: soft-delete (that is Membership leave/cancel/expiry), deactivated, suspended, banned; Better Auth deleteUser as the product action

**Restore**:
An AdminActor returning a Closed User or Organization to usable state before Purge. The Admin panel is the only Restore surface.
_Avoid_: undelete, reactivate, unsuspend; self-serve undo from preferences or email

**Purge**:
Permanent removal of a Closed User or Organization after the grace window. When Workflow is registered, one scheduled run does this: child Organizations before parents, Organizations before Users. A User who still Owns an Organization cannot be Purged. An AdminActor may Purge before the window ends.
_Avoid_: hard-delete as the User-facing noun; File object removal (that is File delete)

**Email verified**:
Whether a User's email address has been confirmed. An AdminActor may mark it true without sending a verification Email.
_Avoid_: treating a verification Email as the only confirmation; Organization Role admin marking this

**UserId**:
The User id. Correct key for personal resources (devices, OAuth, sessions) and optional audit dual-write. Not the org-scoped ownership key. Billing is not a personal User resource.
_Avoid_: MemberId (they are different principals)

**Invitation**:
The accept token (email link, expiry) that attaches a User to an invited Membership. Auth Procedures mint and accept it; not a person and not assignable. See [ADR-0012](docs/adr/0012-auth-trpc-owns-membership.md).
_Avoid_: Waitlist code, Account claim, Team invite; pending Member; a principal apps stamp on rows; Better Auth invite HTTP as the public Membership API

**Waitlist**:
A signup gate: a User is not created until a Waitlist code is accepted. Users may mint those codes.
_Avoid_: Invitation (that is the Membership accept token), Account claim, createInvitationCode

**Account claim**:
An admin-provisioned User that a person later claims via code or magic link.
_Avoid_: Invitation, Waitlist, signup

### Identity and access

**Actor**:
Who a Service call is made on behalf of: `UserActor`, `OrganizationActor`, or `AdminActor`. Organization scope requires an active Membership (User attached, not soft-deleted) and an Organization that is not Closed. Invited Members are not Actors. A Closed User cannot authenticate as any Actor. For an org-scoped Procedure, the Organization is named by the call’s `organizationId` when present, otherwise the session active Organization, otherwise an OrganizationActor already on the call (Workflow jobs / internal). When named from input or session, a live Membership builds OrganizationActor. Webapp `setActive` is the session fallback, not the only source. Cookieless callers (API key, MCP client) must pass `organizationId`. Do not synthesize `session.activeOrganization*`. After Actor resolution, `organizationId` is stripped from handle input.
_Avoid_: Session, Context, Principal, Request, TeamActor; treating MCP allowlist as the Actor; treating `organizationId` on input as replacing Actor

**MCP client**:
A remote Model Context Protocol client (Cursor, Claude Desktop, and the like) that calls the app after Better Auth MCP OAuth, on behalf of a User.
_Avoid_: Agent (that is Mastra), Connection (that is a linked third-party API account), treating the OAuth client as a User or Member

**MCP call**:
A tRPC procedure opted in with `meta.mcp` (`name` and instruction-style `description` required) that an MCP client invokes as a protocol tool. Tool names are a flat list; collisions fail at boot. Org vs User vs Admin follows the procedure’s ActorScope (stamped by `organizationProcedure` / `userProcedure` / `adminProcedure`). Organization-scoped procedures take `organizationId` on input (optional in the tRPC schema; the MCP adapter advertises it required; input wins over session active Organization; required at runtime when there is no session active Organization). McpModule checks the MCP allowlist, then a live Membership builds OrganizationActor. User-scoped procedures use UserActor and skip the allowlist. Admin-scoped procedures use AdminActor and skip the allowlist and the `organizationId` helper. Grant checks always run — it is the Procedure.
_Avoid_: a second catalog (`*.mcp.ts`, module `mcp()` hooks); unguarded MCP handles; treating the MCP call as something other than a tRPC procedure; Tool (the protocol object); Workflow job; Agent; OpenAPI copy as the MCP description

**MCP allowlist**:
The Organizations a given Better Auth OAuth client may pass as organizationId for a User. Chosen at that client’s consent. Per OAuth client, not one list for the User. Not Membership and not Grant; organization-scoped MCP calls still need a live Membership to build OrganizationActor. Changing it requires re-consent. User-scoped MCP calls do not consult it, except list-organizations which returns it. Cookie tRPC and API keys are not OAuth clients and do not use this list.
_Avoid_: Scope, Connection, a User-global org list; treating allowlist as permission to write; applying allowlist to API keys

**ActorScope**:
Auth requirement on a Procedure: `user` | `organization` | `admin`.
_Avoid_: Level (that is Grants), Role, Access; `team`

**Grant**:
A flattened permission tuple: resource, level (`user` | `organization`), role, Action, Access. Declared in `<module>.grants.ts`. Answers whether this Member may perform that Action on those resources. A Grant never creates a Capability.
_Avoid_: Permission, Policy, ACL, CASL statement, AccessModule (removed; Access is Grant width only); Grant level `team`; Entitlement; Capability

**Capability**:
A stable, code-defined key for an Organization-level product ability (`resources.analyze`, `typeorb.publish`). Guards name Capabilities. Not a Plan, Bundle, Grant, or feature flag.
_Avoid_: Entitlement (that is the resolved right); Plan; Feature; flag; treating a brand or app name as the guard key

**Entitlement**:
An Organization's current right to a Capability, supplied by its assigned Test plan or otherwise by the Bundles on its qualifying Subscription's Plan; a legacy billingExempt Organization retains all catalog Capabilities until migrated. Experience-bound operations also respect the Experience's product boundary, and protected operations still require the appropriate Actor and resource Grants; Billing owns Entitlements and the frontend snapshot is not authoritative. See [ADR-0049](docs/adr/0049-test-plans-and-experience-product-boundaries.md), which extends [ADR-0034](docs/adr/0034-billing-owns-organization-entitlements.md).
_Avoid_: Grant; Feature flag; Member-specific app assignment; calling an Assignment an Entitlement at a call site; string globs (`resources.*`); treating skipPlanCheck as every Capability allowed; a Backend Module named Entitlement

**Bundle**:
An immutable named revision of Capabilities assigned together (`knowledge@1`, `typeorb@1`, `brain@1`). A Plan or Test plan names one or more Bundles.
_Avoid_: Plan (that is the commercial offering); Capability; Grant; Entitlement; editing a Bundle in place; per-Capability overrides (not in v1); Stripe Feature

**Assignment**:
The Bundles supplied to an Organization by its selected Test plan or, absent one, its current-environment ACCESS_STATUS Subscription's Plan. It ends when the Test plan is removed/replaced or the supplying Subscription leaves ACCESS_STATUS; legacy `billingExempt` allows catalog Capabilities without creating Assignments.
_Avoid_: Grant; Entitlement (that is the resolved Capability set); a persisted entitlements table; Organization flags; Override; Stripe Entitlements API

**Action**:
Canonical Grant verbs: `read`, `write`, `delete`, `publish`.
_Avoid_: update, create, patch, remove (use `write` / `delete`)

**Access**:
How wide a Grant is: `all` (any entity), `own` (ownership), `org` (same Organization), `none` (explicit deny). Prefer `org` for org owner/admin, not `all`.
_Avoid_: Scope, Role

**Role**:
A named key at User or Organization scope, configured once in `defineAuthRoles` and passed through kernel metadata and `AppConfigProvider`. Starter defaults: User `user`/`admin`; Organization `member`/`admin`/`owner`.
_Avoid_: Grant, Access, permission; Team role scope

**Owner**:
The Organization Role `owner`. Steady state is exactly one per Organization. Creating an Organization (signup) makes that User the Owner. Invite and org self-service cannot grant or change it. A User-role `admin` (AdminActor) may grant Owner only when there is none, or transfer when there is exactly one: promote an active Member and demote the previous Owner to Organization Role `admin` in one operation. Extra Owners from before this rule stay until an Admin demotes them; Auth refuses another Owner grant while more than one exists. The Owner cannot leave; they Close the Organization, or an Admin transfers first.
_Avoid_: multiple Owners as a product feature; inviting Owner; org members UI assigning Owner

### Composition

**Experience**:
A product's public presentation under a configured domain, combining its product identity, Brand Profile and canonical destinations. Its identity is independent of the visiting User and Organization; its product constrains Experience-bound operations without granting Organization Entitlements or resource Grants. See [ADR-0049](docs/adr/0049-test-plans-and-experience-product-boundaries.md).
_Avoid_: tenant, Plan, Capability, Member-to-product assignment

**Brand Profile**:
The reusable display identity of an Experience: name, visual identity and presentation references. Multiple Experiences can present the same product with different Brand Profiles.
_Avoid_: Organization, product permission, theme code

**Kernel**:
`createBackendApp` — the composition root that wires PostgreSQL/Drizzle, Redis, Better Auth, modules, tRPC, Express, startup, and shutdown ([ADR-0003](docs/adr/0003-kernel-owns-express-http-shell.md)). It owns the Express instance, JSON and CORS defaults (origin from the app web URL; library allowed headers), HTTP listen (PORT, all interfaces), and SIGINT/SIGTERM when it is listening. Signal shutdown closes Server event streams, then HTTP, then the rest of Kernel shutdown, then app `onShutdown`, then process exit. JSON and CORS defaults may be mapped; a map that omits a default drops it. Callers may pass an Express instance that has not already applied json/CORS; the Kernel still applies that shell. The Kernel registers `GET /livez` (HTTP liveness without database access) and `GET /healthz` (200 with the Deployment environment when PostgreSQL answers, 503 otherwise) before modules and the SPA. Opt-in baked SPA serving (`spa.root`, skip if missing) is also Kernel HTTP shell ([ADR-0006](docs/adr/0006-kernel-owns-baked-spa.md)). Server events (SSE subscribe) are Kernel HTTP shell and Kernel infrastructure ([ADR-0010](docs/adr/0010-kernel-owns-server-events.md)). Other extra HTTP belongs on a Backend Module `express` hook. Extra shutdown work (telemetry) registers on the Kernel, not a starter signal handler. One-shot Database commands are Kernel-owned and must not boot that HTTP shell, Redis, or queues ([ADR-0005](docs/adr/0005-kernel-owns-database-commands.md)).
_Avoid_: Framework (the stack is composable, not closed), App (that is the product), app-owned CORS as the default path; booting createBackendApp to reset or seed; ad-hoc `express.static` in starter `app.ts`

**Backend Module**:
A `BaseModule` subclass (or `defineBackendModule` object) that contributes tables, repositories, services, tRPC fragments, MCP calls, Express hooks, and workflows. Registered in `apps/*/server/src/app.ts` via `createBackendApp(config, [modules])`. Extra HTTP belongs on the module `express` hook, not ad hoc starter middleware. Baked SPA serving and Server events are Kernel shell, not a module hook ([ADR-0006](docs/adr/0006-kernel-owns-baked-spa.md), [ADR-0010](docs/adr/0010-kernel-owns-server-events.md)).
_Avoid_: Package, Plugin, Feature (when you mean the server module), Model; `backendApp.use`

**Kernel infrastructure**:
`BaseModule`, `BaseService` / `BasePermissionService`, Grants, Procedures, Actors, repositories, list/match query helpers, and Server events. Not a Backend Module — do not pass Base to `createBackendApp`. Canonical import `@m5kdev/backend/base/*` (`./modules/base/*` still re-exports).
_Avoid_: Utils Backend Module; calling Base "the module" as if it were Auth; BillingPermissionService (that is Billing)

**Server event**:
A Kernel-owned, one-way HTTP Server-Sent Event that a resource was created, updated, or deleted. It is addressed to a UserId. It names the resource, its id, that change, and organizationId or null (a tag, not the audience). An optional snapshot of the entity may ride along. Services emit Server events through Auth; emitting to an Organization's Members is Auth resolving Memberships, not a bus audience. The authenticated User subscribes on one stream. The bus does not enforce Grants on snapshots. Redis channels are scoped by app slug and database (`<slug>:<scope>:server-event:`), so Canary and Production share Server events and Staging does not ([ADR-0037](docs/adr/0037-canary-workers-without-schedulers.md)). Not a Core Module. See [ADR-0010](docs/adr/0010-kernel-owns-server-events.md).
_Avoid_: organization-addressed fan-out; WebSocket; Subscription (that is Billing); Notification (that may consume one); Action (that is Grant); Inbound callback; Backend Module

**Core Module**:
A Backend Module that ships in the Kernel package. Apps may omit it from `createBackendApp`. Core set: AI, Auth, Billing, Connection, EmailModule, File, McpModule, Notification, Recurrence, Tag, Inbound callback, Workflow. `@m5kdev/email` is React Email chrome, not EmailModule. EmailPreviewModule is a Kernel-exported helper, not a Core Module.
_Avoid_: Optional Backend Module; putting Core Auth/Billing/File/McpModule into `module-*` packages; treating EmailPreviewModule as Core; a `trpc-mcp` package as the product surface

**Optional Backend Module**:
A Backend Module published as `@m5kdev/module-<name>`: Clay, Docx, Pdf, Social, Video. `create-m5kdev` never adds these packages. When an app depends on one, the pin belongs in `catalogs.m5kdev`. At 1.0 they are experimental: lockstep Semver with the Kernel, quality not guaranteed. Shared contracts/UI for those slices, if added, live in the Optional package — not commons/frontend/web-ui.
_Avoid_: calling Clay "the module" as if Auth were not one; importing them from `@m5kdev/backend/modules/...`

**Connection**:
Linked third-party API accounts. Personal; keyed by UserId, not MemberId. Module id and table stay `connect`. Not Better Auth login OAuth or the `accounts` table.
_Avoid_: Connect as the product noun; treating a Connection row as a login account

**Inbound callback**:
One-shot inbound callbacks with awaitable payloads. Unattributed (not a User or Member resource). A wait may carry a name (Named Inbound Callback) or its own secret. Module id and table stay `webhook`. Not Stripe Billing `POST /webhook`.
_Avoid_: Webhook (when you mean this primitive vs Stripe Subscription sync); Connection; inbox (that is Notification)

**Named Inbound Callback**:
An Inbound callback that carries a name. The name selects a shared secret registered for that name; every wait with that name and no secret of its own shares it.
_Avoid_: Callback type, webhook type, kind (that is Notification)

**App schema**:
The table map the app composes from Backend Module tables plus its own tables. One composition root, passed to the Kernel at boot, to drizzle-kit, and to Database commands.
_Avoid_: generated schema as the source of truth; Kernel merging tables the app did not compose; a second composition root in the Database config

**Database command**:
A one-shot Kernel operation on the app database: migrate, seed, disposable reset, or disposable rebuild. Migrate holds an advisory lock with lock and statement timeouts. Rebuild drops the app-owned schema and migration history and re-applies every migration, for a Development database that drifted. Dispatch and direct-connection pool construction belong to the Kernel; the app supplies App schema, migration history, and optional seed. Runtime uses a separate pooled connection. Reset truncates only app-owned data and preserves Mastra/vector schemas ([ADR-0033](docs/adr/0033-postgresql-only-persistence.md)).
_Avoid_: replica sync; runtime auto-migrations; resetting Mastra/vector data with app reset; Starter Template copies of Database commands

**Database config**:
The app-owned module that passes App schema and optional seed into the Kernel Database command runner. Starter ships it as server `db.ts`. Command parsing is not this module's job.
_Avoid_: m5kdev.ts (that is not the CLI); an app-side command switchboard; composing App schema here

**Shared contract**:
Zod schemas and constants in `apps/*/shared` or `@m5kdev/commons` that server and clients both import.
_Avoid_: DTO (server select/output helpers), types package, API spec; calling this package the Fly app

**Deploy home**:
Where the product image’s Docker and Fly files live: `apps/shared` (Dockerfile, one Fly config and one env example per Deployment environment). The image runs server plus a baked webapp, built separately for each Deployment environment from its own branch. Repo-root `.dockerignore` is the build-context ignore file. Root `app:deploy:<environment>` / `app:secrets:<environment>` call Kernel bins (`m5kdev-fly-deploy` / `m5kdev-fly-secrets`); the wrappers are not Starter copies ([ADR-0009](docs/adr/0009-kernel-owns-fly-commands.md)). Migrations do not run from the image ([ADR-0035](docs/adr/0035-migrations-run-in-github-actions.md)). A Landing-only scaffolded app has no Deploy home.
_Avoid_: Shared contract (that is Zod/constants); treating `apps/shared` as a runnable Node service; a top-level `deploy/` folder; dockerignore copies beside the Dockerfile; app-owned `fly-deploy.mjs` duplicates; requiring Deploy home for Landing to exist; a single production-only Fly config or env example

**Procedure**:
A request-bound Service method built with `this.procedure("name")`: input, auth, resource load, Grant check, then handler.
_Avoid_: Endpoint, Resolver, Route, tRPC procedure (transport wraps this)

**Repository**:
Persistence and query construction for a Backend Module.
_Avoid_: DAO, Store, ORM wrapper

**Service**:
Business rules and orchestration. Owns Grants and Procedures.
_Avoid_: Controller, Use case, Manager

**List query**:
The QueryFilter list request: `page`, `limit`, `sort`, `order`, `filters`, `q`. Served by `queryList` / `queryFind` / `.addFilters`.
_Avoid_: Search params (that is nuqs URL state), Match query

**Match query**:
The QueryMatch list request: `page`, `limit`, `sort`, `order`, `match`, `q`. Served by `matchList` / `matchFind` / `.addMatch`.
_Avoid_: List query, Filter query

**QueryFilter**:
A UI clause on a List query: `columnId`, `type`, `method`, and `value`. Table UI and URL state stay in this dialect.
_Avoid_: QueryMatch; Filter as the name of the List query

**QueryMatch**:
An object of Match query predicates keyed by column. Values are a match, an operator map (SQL `$eq`/`$gt`/`$like`/… and table UI `$contains`/`$after`/`$intersect`/…), or `$and`/`$or`/`$not` groups. Table hooks may derive one from QueryFilters; a QueryMatch does not convert back.
_Avoid_: Filter document, Mongo filter, Filter object, QueryFilter

**Starter**:
`apps/starter` — the reference product: `server`, `webapp`, `landing`, `docs`, `expo`, `email`, `e2e`, `shared`.
_Avoid_: Example, Template (CLI templates live in `packages/cli`)

**Project North Star**:
The purpose, intended experience, and functional priorities of a scaffolded App. It is the reference for judging whether a proposed change serves that App’s goals.
_Avoid_: architecture plan, implementation guide, treating the North Star as a prescription for how to build the App

**Product documentation**:
Public help for people using an App: screen and user-journey guides plus separate usage guides for any exposed backend API or MCP interface, written for each audience's technical knowledge. Every scaffolded App includes a Docusaurus help site in all its supported locales (including regional variants), bundled with Landing by default; serving it with the product server or hosting it separately are alternatives.
_Avoid_: framework documentation; implementation and operations guides; using the public help site for engineering or agent instructions

**Release**:
One Semver version shared by every publishable `@m5kdev/*` package and `create-m5kdev`. Starter apps and the framework documentation site are not part of a Release. See [ADR-0018](docs/adr/0018-one-release-for-publishable-packages.md).
_Avoid_: Project; independent package versions; Managed catalog (that is the third-party pins for a Release)

**Managed catalog**:
The named pnpm catalog `catalogs.m5kdev` a scaffolded app shares with a framework release ([ADR-0004](docs/adr/0004-catalog-lockstep-and-boundary-peers.md)). Those pins move with the release. App-owned pins live in the default `catalog:`. The version promise is lockstep, not a newer compatible minor of drizzle or React than the Kernel.
_Avoid_: lockfile-only pins; Consumer catalog (that is the derived pin set)

**Consumer catalog**:
The catalog derived from Starter for scaffolded apps.
_Avoid_: Managed catalog (that is the app’s enrolled pin set); the stack workspace catalog (it may pin more than consumers get)

**Boundary library**:
A third-party whose types cross the app / `@m5kdev/*` package boundary. Closed set: `drizzle-orm`, `drizzle-zod`, `zod`, `neverthrow`, `@trpc/server`, `@trpc/client`, `react`, `react-dom`, `better-auth`, `express`, `@heroui/react`, `nuqs`. Published packages declare them as peers so the app and Kernel share one physical copy.
_Avoid_: nested Kernel deps (pino, BullMQ, AWS, OTEL exporters); treating OpenTelemetry as an app-facing peer

**Frontend**:
The `@m5kdev/frontend` package: platform-agnostic React providers and data hooks, importable from the Webapp and Expo.
_Avoid_: Frontend Module; Web UI; visual chrome; browser-only APIs (HeroUI, React Router, nuqs, Web Push)

**Web UI**:
The `@m5kdev/web-ui` package: browser Webapp chrome (HeroUI, React Router, nuqs) and browser APIs.
_Avoid_: Frontend; Expo importing this package; treating a `modules/` folder as a registerable Backend Module

**Expo client**:
The `@m5kdev/expo` package: Expo-only adapters (native push). The Starter Expo app may import it; Frontend stays platform-agnostic.
_Avoid_: the Starter Expo app (`apps/*/expo`); putting Expo APIs in Frontend or Web UI

### Deployment

**Deployment environment**:
Where an app runs, named by `APP_ENV`: `local`, `development`, `staging`, `canary`, or `production`. Development and Production always exist; Staging and Canary are optional, chosen at create time. Each deployed environment follows one Git branch (`main`, `staging`, `canary`, `production`) and GitHub Actions deploys it on merge. Canary and Production share the Production database; Development and Staging have their own.
_Avoid_: `NODE_ENV` as the environment (it is `production` on every deployed app); stage; tier

**Environment namespace**:
The BullMQ prefix `<APP_SLUG>-<APP_ENV>` that keeps one Deployment environment's queues, queue events, and workers apart from another's on a shared Redis. Semantic queue names stay the same in every environment.
_Avoid_: prefixing queue names by hand; ioredis `keyPrefix`; a BullMQ prefix that ignores `APP_ENV` (such as BullMQ's default `bull`)

**Promotion PR**:
A pull request that moves tested code to the next Deployment environment's branch: `main` → `staging` → `canary` → `production`, skipping environments the app does not have. Only the expected source branch may open one; it merges with a merge commit, and the deploy checks the branch's tree matches a tested source commit ([ADR-0036](docs/adr/0036-each-environment-builds-from-its-branch.md)).
_Avoid_: hotfix commits on a release branch; feature PRs into a release branch; image promotion

### Product surfaces

**Admin panel**:
The User-role admin UI at `/admin`: Users, Organizations, and optional Waitlist. Organization Role `admin` does not see it. The app sidebar also links to Module admin routes the app composes on `AuthAdminRouter`. See [ADR-0021](docs/adr/0021-admin-panel-sidecar-module-admin.md).
_Avoid_: Admin browser; org Role admin; Billing Portal; import-time module self-registration of admin links

**Module admin**:
A Backend Module's admin routes (for example Billing at `/admin/billing`), linked from the Admin panel sidebar. See [ADR-0021](docs/adr/0021-admin-panel-sidecar-module-admin.md).
_Avoid_: stuffing module screens into the Users/Organizations/Waitlist segment; a second admin shell

**Landing**:
The public marketing site package (`apps/landing`). Own Fly app, separate from the product image when one exists. Starter ships one page (name, pitch) on React Router + HeroUI v3 + Tailwind v4. It does not link to the Webapp. A scaffolded app may be Landing alone — no Kernel, Webapp, or Expo ([ADR-0025](docs/adr/0025-landing-only-create-has-no-kernel.md)).
_Avoid_: Webapp (the authenticated SPA baked into the product image); treating Landing as requiring a server or Deploy home

**Workflow**:
A persisted background run (optional cron). Status: `queued` | `running` | `completed` | `failed`. Payload is serializable ids and typed input, not a request. Org-scoped runs stamp MemberId. Each row records the Deployment environment that enqueued it; reconcile and lifecycle updates only touch rows of their own environment, so Canary never reconciles Production's runs ([ADR-0037](docs/adr/0037-canary-workers-without-schedulers.md)). The `environment` column's default `'production'` is the backward-compatible migration value for existing rows (and for code from the previous release that does not write it); it is not a default namespace, since the Kernel always writes `APP_ENV`.
_Avoid_: Job, Queue, Task, Recurrence (that is the repeating-event store)

**Recurrence**:
A repeating calendar pattern stored as a row with RRULE-shaped rules. A log of repeating events (for example employee shifts). Not a Workflow; the models are unrelated.
_Avoid_: Workflow, cron (that is Workflow), schedule

**Device**:
A User's push endpoint (web, iOS, Android). Personal; keyed by UserId, not MemberId. Web push and mobile push (iOS+Android) are different delivery Channels that use Devices.
_Avoid_: Notification (that is the inbox instance)

**EmailModule**:
The Core Module that renders registered Email templates and sends them through Resend. 1.0 apps register it with Auth (Auth depends on it). Not a Notification, not a Channel, not `@m5kdev/email` chrome. Notification may call it to deliver the email Channel; EmailModule does not own inbox or Channel policy.
_Avoid_: Email (the address or the Channel); Notification; the `@m5kdev/email` package; EmailModule without Auth as a 1.0 composition

**Email template**:
A named React Email document registered on EmailModule and selected by key at send time.
_Avoid_: Notification kind; chrome; CLI Template

**Notification kind**:
A developer-declared class of Notifications, listed in the app Shared contract. Mute and Channel preferences apply to the kind, not to a single instance.
_Avoid_: Notification (that is the instance); Email template; a kinds table as the source of truth

**Channel**:
A delivery means for a Notification: in-app, web push, mobile push, or email. In-app is visibility in the inbox, not whether the instance exists. Server event is not a Channel; creating a Notification emits a Server event addressed to that UserId.
_Avoid_: Server event; Device (that is the endpoint web/mobile push uses); treating SSE mute as a Channel

**Notification**:
A persisted inbox instance owned by a Member and classified by a Notification kind. Always inserted on send (orchestration), even when in-app is muted. Inbox visibility is decided at send from the in-app Channel; later preference changes do not hide or reveal existing instances. Unread until the Member marks it read. Org-scoped; keyed by MemberId. The inbox is that Membership only (the active Organization), not a merge across Organizations. First successful web push, mobile push, and email are stamped on the instance; every outbound attempt is a send log.
_Avoid_: UserId as the ownership key; Device, Email, push, send log, Server event

**Send log**:
An outbound delivery attempt for a Notification on web push, mobile push, or email (not in-app). Readable with that Notification. One attempt per Device or email send, not the inbox instance.
_Avoid_: Notification (the instance); Device (the endpoint)

**Notification preference**:
A Member's off switch for a Channel of a Notification kind. Offered Channels are that kind's default Channels and start on. Missing preference means on. Preference wins over the Channels named in send. Distinct per Membership, so the same User can mute a Channel in one Organization and leave it on in another.
_Avoid_: User-wide mute; browser or OS push permission; Device enabled flag

**File**:
An inventoried S3 object: a `files` row plus the object at `(bucket, key)`. Named by File id or that pair. Status: `PENDING` | `UPLOADED` | `DELETED` | `FAILED`. Personal Files stamp UserId; org-scoped Files stamp MemberId. See [ADR-0030](docs/adr/0030-file-is-inventoried-s3-object.md).
_Avoid_: Upload (the action), Asset, Attachment, Blob; a local-disk object as a File; an S3 object with no row; path (that is key); Team as a File owner; storing a presigned URL or S3 key on another entity (store File id)

**Plan**:
Named commercial offering in app code (`StripePlan` / `StripePlansConfig`). Not a database row. Not a Stripe Product. A Plan cites one Stripe Product id per currency and 1..N Prices under each Product. When Entitlements are in use, the Plan names 1..N Bundle revisions (a brand Plan lists that brand plus shared brain Bundles; an all-in-one Plan lists every included Bundle). The catalog names a Trial Plan per currency. Seat billing is a catalog switch, not a per-Plan field. See [ADR-0017](docs/adr/0017-billing-org-paywall-seat-billing-opt-in.md), [ADR-0019](docs/adr/0019-billing-prices-per-currency-product.md), [ADR-0020](docs/adr/0020-trial-price-at-start-card-catalog-switch.md), and [ADR-0034](docs/adr/0034-billing-owns-organization-entitlements.md).
_Avoid_: Product (that is the per-currency Stripe Product); Tier; Subscription; Bundle (the Plan names Bundles; it is not one); `limits` / `group`; treating monthly/quarterly/yearly as separate Plans; `annualDiscountPriceId` as a unique field; a single global trial Plan name when currencies disagree; Stripe Feature

**Test plan**:
A named selection of Bundles assigned to an Organization by an AdminActor for internal testing, independent of Stripe and taking precedence over subscription-derived access while assigned. Test plans are reserved for internal testing; customer access uses Stripe Subscriptions, including Trials and discounted Subscriptions. See [ADR-0049](docs/adr/0049-test-plans-and-experience-product-boundaries.md).
_Avoid_: Plan (the commercial offering); Trial Plan; Stripe sandbox Subscription; fake Subscription; customer complimentary access; per-User access

**Price**:
One recurring option on a Plan: Stripe Price id, currency, interval, interval_count, unit amount, and optional `freeTrialDays`. Monthly, quarterly, and yearly are Prices on the same Plan. The Trial Plan's Product may name one default Price for Trial.
_Avoid_: Plan; Product; Subscription (that is the synced row)

**Trial Plan**:
The Plan the catalog names for Organization currency (a map, not one global name). Default Trial Price and the card-required Plan page list Prices on this Plan's Product.
_Avoid_: a different trial Plan per Price interval; treating Trial Plan as a Stripe Product

**Organization currency**:
Frozen ISO code on the Organization, set at create the same way locale is (payload or catalog default). An AdminActor may set it only when it is null; then it freezes. Stripe Customer and Prices use this currency's Product. Never switched once set. A User may only own live Organizations in one currency: omit copies the owned currency; an explicit mismatch is rejected. Closed Organizations still count; after those Organizations are Purged, a new one may pick again.
_Avoid_: deriving currency from locale on every read; a User-keyed currency column; switching USD↔PLN in Billing Portal; lookup of Stripe Customer by email to share currency; Admin changing a currency that is already set

**Trial**:
The unpaid `trialing` period of a Subscription. Length comes from the billed Price's `freeTrialDays`, else the Trial Plan's `freeTrial.days`, or from the days an AdminActor enters when starting one from Billing Module admin. `freeTrialDays: 0` on a Price means no Trial for that Price. The Trial Price is the catalog default Price on that Plan's Product for Organization currency, the Price the Owner Checkouts, or any catalog Price the AdminActor picks. Stripe owns start and end and cancels at end when there is no payment method; the local row stores trialStart / trialEnd. `freeTrial.seats` exists only when Seat billing is on.
_Avoid_: Plan, beta, Stripe Customer; requiring seats when Seat billing is off; Interval pick mid-Trial; treating a stand-in as unchosen; Coupon (that is an Admin discount on a paid Price); Admin editing `trial_end` on an existing Subscription

**Stripe Customer**:
The Stripe Customer for an Organization (not a User). Two ids: production and sandbox, the same split as Plan catalogs and Subscription. Kernel uses the NODE_ENV switch as Plans; create writes only the current env’s id so sandbox never overwrites production.
_Avoid_: User as Customer; `users.stripeCustomerId`; one id shared across live and test Stripe accounts; Promotion Code

**Coupon**:
A Stripe Coupon already in the Stripe account (percent or amount off, duration). AdminActor applies at most one onto an Organization Subscription. Not Trial. Not a $0 Price. Not a Promotion Code. See [ADR-0022](docs/adr/0022-complimentary-billing-admin.md).
_Avoid_: Complimentary; Trial; free Subscription as a Kernel grant; paywall bypass (that is billingExempt); customer-facing promo on the Plan page; Kernel-created Coupon catalog

**Checkout**:
Stripe-hosted start of a Subscription when the Organization has none in this Stripe environment. When Trial requires a payment method, Checkout starts Trial on the Trial Price (default or picked) and collects the card; there is no access until it completes. When Trial does not require a card, Checkout is not used to start Trial. `allowCardlessTrial` starts Trial without Checkout.
_Avoid_: Billing Portal; a second Subscription on an already-trialing Organization in this environment; using Checkout to change interval after convert; treating a sandbox Subscription as blocking production Checkout; using Checkout to add a card onto an existing Trial

**Billing Portal**:
Stripe-hosted management of an existing Subscription (Plan, interval, payment method, invoices). After convert, interval change is this, not the Kernel Plan page. Adding a card onto an in-progress Trial is this, not Checkout.
_Avoid_: Checkout; in-app Plan switch after paid; collecting the first card when no Subscription exists (that is Checkout)

**Seat billing**:
An app-level switch on `StripePlansConfig`. On: Stripe quantity is the count of billable Memberships, and Trial requires `freeTrial.seats` as that cap. Off (the default): quantity is one, Trial has no seat count, Membership count is not a billing check. A billingExempt Organization skips Seat billing entirely.
_Avoid_: usage/metered billing; mixing on and off across Plans; billed Memberships when the switch is off; Seat as a synonym for Membership

**billingExempt**:
A deprecated Organization-wide exemption from the paywall and Seat billing that allows every catalog Capability, retained temporarily for existing Organizations until all consuming apps migrate. New internal testing uses Test plans and customer access uses Stripe Subscriptions; a selected Test plan takes precedence over this legacy exemption. See [ADR-0049](docs/adr/0049-test-plans-and-experience-product-boundaries.md) and its [removal plan](docs/agents/test-plan-migration.md); the original behavior is recorded in [ADR-0023](docs/adr/0023-organization-billing-exempt.md).
_Avoid_: skipPlanCheck (that is the app-wide BillingProvider override and does not grant Capabilities); skip subscription check as the Kernel noun; grandfathered; Coupon as the bypass; stuffing this into Organization flags; using this to start Trial without a card (that is allowCardlessTrial)

**allowCardlessTrial**:
An Organization boolean. AdminActor may waive catalog `trialRequiresPaymentMethod` for this Organization: Kernel starts at most one cardless Trial per Stripe environment (picked-at-sign-up Price else default Trial Price) without Checkout. It does not skip the paywall (that is billingExempt). New Organizations start false; children do not inherit. Clearing it while trialing keeps access and sends the Owner to Billing Portal for a card; turning it on again drops that gate. After that Trial ends they pay via Checkout; Admin Create Subscription with trialDays remains. See [ADR-0026](docs/adr/0026-organization-allow-cardless-trial.md).
_Avoid_: billingExempt; skip credit card check as the Kernel noun; a second cardless Trial via the switch; stuffing this into Organization flags; using Checkout to add a card onto the open Trial

**Subscription**:
Local row re-synced from Stripe; Stripe is the source of truth. The billed party is the Organization, not a User. One mutable row per Organization per Stripe environment (`production` | `sandbox`), the same split as Customer and Plan catalogs. Paywall, admin, Checkout, and Seat billing use this process environment's row only. Stamp MemberId for attribution; do not key billing by UserId. Access while the current-environment status is `active`, `trialing`, or `past_due`, or while the Organization is billingExempt. When Entitlements are in use, a current-environment ACCESS_STATUS Subscription supplies that Plan's Bundle Assignments unless a Test plan overrides access; it does not use the Stripe Entitlements API. See [ADR-0017](docs/adr/0017-billing-org-paywall-seat-billing-opt-in.md), [ADR-0023](docs/adr/0023-organization-billing-exempt.md), [ADR-0024](docs/adr/0024-subscription-per-stripe-environment.md), and [ADR-0034](docs/adr/0034-billing-owns-organization-entitlements.md).
_Avoid_: Plan, personal User subscription; Stripe customer linkage on the User; one row shared across live and test Stripe; a sandbox ACCESS_STATUS granting production access; treating skipPlanCheck as every Capability allowed

**Tag**:
A polymorphic label attached to any resource type via taggings. Ownership is UserId (personal), MemberId (Member-owned), organizationId (org-shared), or the platform Support catalog (shared among platform admins). Support Tags apply only to Support Cases.
_Avoid_: Label, Category (unless the product truly means a separate taxonomy); treating shared Support Tags as personal Tags or Organization tenancy

### Customer support

**Support requester**:
The owner of a private Support Case: either a signed-in User or a Guest support requester.
_Avoid_: User (when the requester is a guest), Organization contact

**Guest support requester**:
An unverified support identity local to one browser or app installation, independent of a User account. Its supplied email and other identity details are contact information, not proof of identity.
_Avoid_: verified User, anonymous User, email account

**Support Case**:
A private support request owned by one Support requester and handled by platform admins. A Support requester may have several independent Support Cases; an associated Organization is context and does not give its Members access.
_Avoid_: Conversation (the AI transcript), Thread (Mastra Memory), a permanent per-User message stream, an Organization-shared request

**Support Message**:
An individual entry in the history of a Support Case, attributed to its sender. It is either public to the Case's Support requester and platform support or an Internal note restricted to platform support.
_Avoid_: AI turn, Notification

**Internal note**:
A Support Message visible only to platform support, outside the exchange shown to the Case's Support requester.
_Avoid_: public reply, customer-visible activity

**Resolution cycle**:
One opening or reopening of a Support Case through its next resolution. A new Support requester message on a resolved Case begins another cycle in that same Case.
_Avoid_: a new Support Case, permanent closure

**Support language**:
The language selected for replies to the Support requester in a Support Case, independently of the app UI locale and admins' working languages.
_Avoid_: app locale, admin translation target

**Support desk**:
The platform-admin interface for handling Support Cases.
_Avoid_: Organization admin support, Notification inbox

### AI usage

**AI Usage**:
Consumption of AI models attributable to a User, Organization, or the platform, including inference, embeddings, and background Memory work, measured in tokens and provider spending in USD.
_Avoid_: application credits; Subscription charge; treating background Memory work as unrelated platform overhead when its User or Organization is known

**AI Allowance**:
A configurable monthly USD spending threshold for admitting new AI work for a User across the app, an Organization, or platform-attributed tasks. Admitted work may cross the threshold and Memory maintenance remains allowed above it; allowances are independent of Subscription billing.
_Avoid_: guaranteed maximum monthly spend; token ceiling; Subscription entitlement; billingExempt; provider account balance

**AI Operation**:
An AI task producing new product work, including scheduled/background execution, whose admission covers its nested model work, tool activity, fallbacks, and declared retries. It may finish after crossing an AI Allowance threshold.
_Avoid_: individual provider call; treating each model step as a new allowance admission

**Memory Maintenance**:
AI work that maintains stored Memory, including observation, reflection, and storage embeddings. It remains attributable AI Usage above an AI Allowance threshold; new background product work is not Memory Maintenance.
_Avoid_: any background AI job; a caller-selected allowance bypass

**Safe Output Schema**:
The permissive structure expected from generated AI output, limited to constraints suitable for the selected generation provider/model.
_Avoid_: complete business validation; assuming every Zod refinement is a generation constraint

**Strict Output Schema**:
Optional validation of essential application requirements after an AI output satisfies its Safe Output Schema.
_Avoid_: mandatory validation for every field; treating a strict failure as failure to produce the safe structure

**Platform AI Task**:
AI work attributable to neither a User nor an Organization, with its own recorded platform usage.
_Avoid_: arbitrary background work; Organization-only work; assigning an unrelated User

### AI conversations

**Conversation**:
Ordered UI transcript of AI turns. A turn is a Vercel AI SDK `UIMessage`. When persisted, it is the UI projection of a Thread. Ownership follows that Thread's resource.
_Avoid_: Chat (collides with the unused `chats` table, Chatwoot, and model category `"chat"`); Thread (that is the Mastra store)

**Thread**:
A Mastra Memory thread. `thread` is the Conversation id. `resource` is UserId (personal), MemberId (Member-owned), or organizationId (org-shared). Threads are unbound in Memory (not keyed by Agent). See [ADR-0007](docs/adr/0007-mastra-thread-over-chats.md).
_Avoid_: using Thread for the UI surface; the `chats` table

**Agent**:
A named Mastra agent the app registers. A Conversation selects which Agent answers; Agent is not the Thread key.
_Avoid_: Assistant, Bot, Model; MCP client

**McpModule**:
The Core Module that serves MCP to MCP clients: mounts the tRPC-MCP adapter for procedures with `meta.mcp`, holds the MCP allowlist, and ships list-organizations as a user-scoped tRPC procedure with `meta.mcp`. Apps omit it from `createBackendApp` to disable MCP (Kernel then does not enable MCP OAuth or MCP HTTP). Better Auth MCP OAuth stays on Auth. Not a second call catalog besides tRPC. 1.0 Core modules other than McpModule do not mark procedures with `meta.mcp`; Starter Posts marks list-posts and create-post only.
_Avoid_: `*.mcp.ts` / module `mcp()` hooks as the catalog; Optional `@m5kdev/trpc-mcp` package as the product surface; Kernel-owned MCP HTTP like tRPC; scraping Service properties; OpenAPI descriptions as MCP descriptions
