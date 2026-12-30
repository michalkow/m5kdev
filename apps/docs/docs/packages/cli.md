# create-m5kdev

Use the CLI to create an app or maintain one that already has a managed template. Run it from pnpm with the exact release you want to create or adopt.

## Create a project {#create}

```sh
pnpm dlx create-m5kdev@0.51.0 my-app --yes
```

This creates the default web app and installs dependencies. Use the
[local setup guide](../guides/getting-started.md) to start PostgreSQL and sign in.

| Option | Choose it when |
| --- | --- |
| `--platform web\|expo\|both\|landing` | Select web, native, both clients or a landing-only site. Expo also includes the server. |
| `--name`, `--description` | Supply the app identity up front. |
| `--docs-host landing\|server\|standalone` | Choose where public product help is served. A landing-only project can choose Landing or standalone. |
| `--local-deploy` | [Release a product locally](../guides/local-releases.md) and omit generated Actions workflows. Use `update --github-actions` to restore them. |
| `--environments staging,canary` | Add optional deployment environments to a server-backed app. |
| `--with-test-harness` | Include the end-to-end harness in a server-backed app. |
| `--yes` | Accept defaults. With no platform specified this gives you web and its always-on features. |
| `--skip-install`, `--skip-git` | Generate source before installing dependencies or initializing Git. |
| `--force` | Explicitly allow a nonempty destination. |

The Playwright servers set `APP_ENV=local` and `AUTH_E2E_PROFILE=standard`
or `waitlist`. Only these local runs mount the test harness routes. Leave
`AUTH_E2E_PROFILE` unset for everyday development.

### Choose features

Interactive creation offers feature IDs. Web and Expo already include Auth,
Email and Posts. Landing-only projects contain the public site and product
help. Select individual modules in the interactive prompt:

| Id | What selecting it does |
| --- | --- |
| `files` | File module + web Files UI |
| `workflows` | Workflow module + demo job + run-status UI |
| `ai` | `AIModule` + app-owned Mastra Agent + `/conversation` |
| `notifications` | Experimental. Notification tables, `NotificationModule`, Shared kinds, web inbox/preferences UI, Expo `/notifications` |
| `mcp` | `McpModule` + MCP allowlist and Better Auth OAuth tables + Starter Posts `meta.mcp` on `list-posts` / `create-post`. Default off. Selecting it registers the module in the generated server. |
| `billing` | Records the feature id only. Does **not** scaffold `BillingModule` |
| `support` | Support module, widget/desk, versioned API and guides. **Default off.** Implies `files`, `tags` and `workflows`; AI remains independent. |
| `tags` | TagModule and Tag tables; owner-filtered generic Tag operations and shared Support taxonomy integration |
| `connect` / `webhook` / `recurrence` | Experimental stubs. Prompt-only; empty template paths |


Install [optional backend packages](./index.md#optional-backend-modules) separately.

When you upgrade a Landing-only project with `update --platform web` or
`update --platform expo`, the CLI keeps a nonempty `BETTER_AUTH_SECRET` from
`apps/shared/.env`. If that value is missing or blank, it uses the one from
`apps/landing/.env` or generates a fresh secret if both are empty. The secret
stays in `apps/shared/.env` and is excluded from managed state.

### Check module filenames

In a server-backed Starter, run `pnpm check:modules` after adding a module file.
See [Name a module file](../modules/base/index.md#name-a-module-file) for the
folder and filename conventions. Generated CI checks new paths against
`origin/main` on branches and against the previous commit on pushes to main.
The first push creating main checks all paths.

When updating an existing AI app, follow
[Conversation prompt paths](../guides/v0.51.0-conversation-prompts-migration.md)
and preview the changes with `update --dry-run`.
Keep custom Conversation instructions in the factories under
`apps/server/src/modules/conversation/prompts/`. Both the app and
`apps/server/mastra.ts` import persistence settings from `conversation.mastra.ts`.
The `ai:extract-links` command now runs `apps/server/src/extract-links.ts`.
Review any conflicts on customized files before applying the update.

## Check or update an app

Run these commands from the app root. Replace the version with your intended release.

| Command after `pnpm dlx create-m5kdev@0.51.0` | Result |
| --- | --- |
| `init` | Enroll a compatible checkout and record the template baseline in `.m5kdev.json`. |
| `doctor` | Inspect source, environment configuration, catalog pins, installed packages and executable paths. |
| `doctor --full` | Also run the configured type checks, lint, builds and product help build. |
| `update --dry-run` | Preview the reconciliation plan. |
| `update` | Apply a conflict-free plan from a clean Git tree. Install when dependencies need repair. |

Use `--json` for machine-readable diagnostics. `update --skip-install` leaves
installation outstanding. If installation fails after sources were applied,
repair the installation and run verification again. `update --platform` can
extend a landing-only app to web, Expo or both. `update --environments` adds
environments. Follow the [release-specific steps](../upgrades.md) for your version.

## Read the doctor report {#verification-evidence}

**Verified** means the named check succeeded. **Configured but untested** means
the files or settings exist and the operation still needs exercising.
**Blocked** identifies a failed check or missing prerequisite and its next step.
Template application and postflight verification have separate results.
For a server-backed app, `doctor` and the `update` preflight and verification
checks inspect `apps/shared/.env` first. When that file is absent they use
`apps/shared/.env.development`. If both exist, `.env` is the diagnostic path.
Database URL checks name the selected file and do not print its values. This
selection does not change the environment used by commands run by `doctor --full`.

## Public product help

Write guides in the generated app’s `apps/docs/docs/` and configure locales
in `apps/locales.ts`. Run `pnpm docs:dev` to read help on port 3001 and
`pnpm docs:build` to verify every configured locale. By default Landing serves
the build at `/documentation`. Server hosting bundles it with the product
image. Standalone hosting gives help its own deployment. Existing managed
apps retain their recorded host and app-authored guides on update.

## Agent instructions

Generated apps include root `AGENTS.md`, scoped server and web instructions
where applicable, domain terminology and GitHub issue guidance. If you supply
a `PROJECT.md`, agents use it for the product's purpose and priorities.
Public-facing changes begin with the reader's task and example and include the
affected docs. This applies to direct implementation too.

All templates cover timeouts for long operations. Server templates also explain
[how to choose a generation method](../modules/ai/index.md#choose-a-generation-method),
validate structured output and use production traces to set output limits.

## Changesets

Run `pnpm cs:add` to record the affected packages, bump and summary in a
Changeset. Commit it with the change. To prepare a release, run
`pnpm cs:version` and `pnpm install`, then review versions, changelogs and
the lockfile together. Generated app packages remain private.

## Keep removed Starter files out of upgrades

After removing an example module, add a top-level `excludedPaths` array to
`.m5kdev.json` and commit it with the removal. For example, use
`["apps/server/src/modules/posts/"]` to skip that directory and future files
beneath it. Use an exact filename to skip a single file. Preview with
`update --dry-run`. The CLI reports changes to skipped paths and preserves
the list on update. Remove an entry after applying the exclusion and preview
again to restore the current template files.

Use paths relative to the app root under server, shared, webapp or Expo
`src/modules/`, under `apps/e2e/tests/`, or the exact
`.github/workflows/check.yml` path if you replaced that workflow. Leave
`excludedHashes` to the CLI. Exclusions skip merge-managed paths. They do
not remove files or update references, suppress migrations, or override
required and ensured files. When an excluded file moves to another optional
path, the CLI carries that exclusion to the new path. Review the old and new
paths in the preview. Upstream removals are reported once.

For apps using GitHub Actions, `doctor` warns when it cannot identify PR
steps running pnpm lint, type checks, tests and applicable module and AI
checks. It examines run commands in any PR workflow. Wrappers and reusable
workflows may need manual review. This check cannot prove the jobs ran.

Generated GitHub Actions checks run on pull requests and pushes to main.
AI apps also run [the managed generation check](../modules/ai/testing.md).
Keep provider replays in the ordinary test suite. Live evaluations require
a separate, explicitly enabled test environment.
