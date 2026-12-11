---
sidebar_label: Module composition
---

# Build a backend module

Extend BaseModule to compose repositories, services and a router. Import the supporting types from `@m5kdev/backend/base/*`. Register the concrete module with the Kernel.

## Define the public operation

For example, the Posts list requires an active organization, filters by its id
and returns a page of rows. Inside a `PostsService` with its repository injected:

```ts
readonly list = this.procedure("list")
  .input(postSchemas.input.list)
  .output(postSchemas.output.list)
  .requireAuth("organization")
  .addContextFilter(["organization"])
  .handle(({ input }) =>
    this.repository.posts.queryList(input, {
      globalSearchColumns: ["title", "excerpt", "content"],
    })
  );
```

Use `handleTRPCResult(await postsService.list(input, ctx))` in the router.
The service owns the query scope. The repository applies it to the database.

## Compose the module {#basemodule}

In `posts.module.ts`, return the router under the same name the React
client will use. This method belongs to the concrete `PostsModule`. Its
`services` hook has already provided the Posts service.

```ts
override trpc({ trpc, services }: ModuleTRPCContext<PostsModuleDeps, PostsModuleServices>) {
  return createBackendRouterMap("posts", createPostsTRPC(trpc, services.posts));
}
```

The result exposes `posts.list` when the app registers `new PostsModule()`.
Follow the app's `posts.trpc.ts` to see how its query delegates to the
service above. [Module composition API reference](./api.md)

Declare required module ids in `dependsOn` and optional integrations in
`optionalDependsOn`. The Kernel resolves them and passes instances through
`deps`. Use `dbDependsOn` for table dependencies such as the Posts foreign key
to Auth. Registering Base itself is unnecessary.

## Actors and grants {#actors}

A User actor identifies a signed-in user. An Organization actor also carries
the active organization id, role and membership id. Use the membership id for
ownership of organization records. An Admin actor requires the platform admin
role. The Kernel also provides a Team actor for compatible integrations.
[Model ownership](../../guides/organizations-and-members.md)

Use `BaseService` for business logic and `BasePermissionService` when the
service enforces Grants. Define the actions in the module's grants file.
For a write procedure, call `.access({ action: "write", ... })` with the
resource needed for that grant. User-level ownership in organization context
uses `memberId` when present.

## Results and errors

A fallible operation returns a `ServerResult<T>` or `ServerResultAsync<T>`.
Use `ok(value)` for success and handle `result.isErr()` before reading the
value. Return `this.error(...)` for an expected failure. The tRPC adapter
unwraps the Result at the transport boundary.

For programmatic predicates and nested groups, use
[Match query](../../guides/list-query-and-match-query.md) in place of the List
query used by Posts.
