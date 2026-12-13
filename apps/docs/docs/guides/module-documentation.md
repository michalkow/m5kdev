---
sidebar_label: Write framework docs
---

# Document a module

Start with the call you want an application developer to write. A developer who
already knows File should recognize how to register Tag, call a procedure and
handle its result. Read the closest module page alongside its implementation
before choosing names, inputs, defaults or return values.

## Before the spec

Draft the reader's task, the smallest example that accomplishes it and what
success looks like. Use the example to decide which concepts the caller needs
to know. For implementation-first work, sketch the call in the change and
compare it with a documented sibling before committing to the interface.

For example, File and Tag both expose a list procedure. An app developer can
supply the familiar pagination fields and read `rows` and `total` from either
result. If a new list needs different ownership rules, explain who can see its
rows. Keep the pagination contract familiar. [List queries](./list-query-and-match-query.md)

## Write the page a caller needs

1. **Name the task.** “Upload a file” tells the reader where to start. Open
   with the outcome and any prerequisite that would prevent the example working.
2. **Show one path through the API.** Give the public import, where the snippet
   belongs and the smallest useful call. Show the returned value or visible
   change. Identify app-owned variables when a snippet extends an existing app.
3. **Explain the choices.** Introduce an option when the reader has a reason to
   use it. Document input, default, output, access and recoverable errors near
   the operation they affect. Use a table for values someone will look up.
4. **Give the next step.** Link the related task or deeper reference. Put upgrade
   instructions in the release guide so a new user can follow today's example
   without knowing an earlier API.

Keep a capability in one place under `modules/`, even when it spans several
packages. A package page answers “what do I import?” A guide walks through a
task. Use the same domain terms, import paths and example order across related
pages. Give a genuinely different behavior its own explanation.

## Add an API reference readers can look up

Keep the worked example near the start. Give each public call a lookup entry
with its exact name, caller or scope, required and optional inputs, successful
return shape, and errors the caller can act on. Include defaults and units
when a wrong assumption would change behavior. For an operation available
over two transports, show how the procedure and HTTP route correspond.

Give every module its own `modules/<id>/api.md` page, even when it exposes
one method. Set `sidebar_label: API reference` and name the module in the
page title. Keep walkthroughs in the overview and task guides. Group the
reference by task and link back to a worked example.

Use `moduleSection(id, label, ...guides)` in the sidebar. It puts the API
reference last. Link directly to `api.md` from both the module overview and
the [module index](../modules/index.md). For a guide that combines several
modules, identify the owner of each call and link to its full signature.

## Check the published result

Check examples against the public exports, signatures and an actual call site
or focused test. Follow the links from the sidebar and read the example in its
rendered order. From the framework checkout, run `pnpm docs:build`. Use
`pnpm docs:dev` for local editing. For release guides, follow the repository's migration authoring instructions in
`apps/docs/docs/AGENTS.md`.

For examples of the reading experience to aim for, see how Express takes a
small program through to its first response, how Mantine starts a component
page with usage, and how Expo walks a new developer through project creation.
[Express example](https://expressjs.com/en/starter/hello-world/),
[Mantine Button](https://mantine.dev/core/button/),
[Create an Expo project](https://docs.expo.dev/get-started/create-a-project/).
