---
sidebar_label: API reference
---

# Module composition API reference

Import `BaseModule` and its context types from
`@m5kdev/backend/base/base.module`. The class takes the dependency map,
tables, repositories, services and routers as type parameters.
[Build a backend module](./index.md#basemodule)

## Registration and lifecycle

Give the module a unique `id`. Declare required services in `dependsOn`,
optional ones in `optionalDependsOn` and schema dependencies in `dbDependsOn`.
Use the entries on `ctx.deps` for another module's repositories or services.
Check that an optional dependency is present before using it.

| Hook | Return or register |
| --- | --- |
| `repositories` | Repositories constructed with the app database and schema |
| `services` | Services with explicit maps of repositories and other services |
| `trpc` | Namespaced routers assembled with `createBackendRouterMap` |
| `express` | HTTP endpoints that need Express |
| `workflows` | Jobs and schedules when the Workflow runtime is present |
| `auth` | A Better Auth instance when this module owns authentication setup. |
| `startup` / `shutdown` | Run initialization or cleanup. Return void or a Promise of void. |

`createBackendRouterMap(namespace, router)` from `@m5kdev/backend/app`
returns a map keyed by the supplied namespace. A server-only module can
omit the router hook.

## Authorize a procedure

| Operation | Contract |
| --- | --- |
| `this.procedure(name)` | Start a named operation on the service. Attach the input and output schemas with `.input(schema)` and `.output(schema)`. |
| `.requireAuth("organization")` | Require organization context and expose the authenticated actor to the handler. |
| `.addContextFilter(["organization"])` | Scope list input using the actor before the repository query. |
| `.loadResource(key, loader)` | Load a resource into procedure state for authorization and subsequent use. |
| `.access({ action, entityStep })` | Check the grant action against the resource stored under the named step. |
| `.handle(fn)` | Supply the implementation. Call the resulting procedure with `(input, ctx)` and unwrap the Result at the transport boundary. |

A denied single resource returns `FORBIDDEN` before the handler runs. For an
array or a page, the handler sees the allowed rows in `state.access`. When
you use `entityStep`, the named step also holds the filtered collection.

Use `entities: ({ input }) => …` to load a resource only if the grant needs
it. A grant that allows every resource can skip this resolver. Put required
work in a separate step.

Use `BasePermissionService` for grant checks and `BaseService` for operations
that need no grants. [Actors and grants](./index.md#actors)
