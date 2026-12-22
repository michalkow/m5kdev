---
sidebar_label: Local releases
---

# Release an app without GitHub Actions

Choose local deployment for a product you want to ship from your computer.
GitHub still hosts the repository and promotion pull requests. The default
for other apps remains GitHub Actions.

```sh
pnpm dlx create-m5kdev create my-app --local-deploy --yes
cd my-app
# After configuring Git, Fly, the databases and environment files
pnpm app:release:doctor
pnpm app:release:migrations
pnpm app:release:full
```

A successful full release reports a healthy Development deployment of the
remote main commit, the promotion result and a healthy Production deployment
of the same source tree. No local release applies database migrations.

## Choose the deployment mode

For a managed app use `pnpm dlx create-m5kdev update --local-deploy --dry-run`
and review the proposed changes. Run the same command without `--dry-run` to
apply them on a clean branch. Commit the changes and lockfile, then land them
on `main`. Updates remember the choice. Use `update --github-actions` to
restore [workflow deployment](./deployment-environments.md) after configuring
GitHub environments and secrets.

Local mode removes the generated Actions workflows for checks, promotion,
product, Landing and standalone docs. The updater reports conflicts for
customized versions. Independently added workflows remain yours. Review those,
existing branch protections and workflows on older branches before switching.
A branch with an older workflow can still run it during the transition.
No release command changes repository settings or bypasses required checks.
Run lint, tests and type checking locally before promoting. Landing-only apps
keep their existing deploy commands and cannot select local product releases.

## Set up the app

Use Node 24, pnpm, Git with `merge-tree --write-tree`, Fly CLI and, for full
releases, GitHub CLI. Sign in with `fly auth login` and `gh auth login`.
Keep the github.com remote named `origin` and enable merge commits. Create
each configured release branch from its predecessor and push it. Each Fly
app must exist. Configure the databases, Redis and public URLs for each
environment as described in your generated deployment guide.

Keep filled-in `apps/shared/.env.<environment>` files ignored. For each
target the runner checks the calling checkout, then the primary Git worktree.
Use an explicit file with e.g.
`M5KDEV_ENV_DEVELOPMENT=/secure/dev.env pnpm app:release`. An explicit
path takes precedence. The runner validates `APP_ENV`, `APP_SLUG`, database,
Redis, authentication and public URL settings. It never uses the local
development server's unsuffixed env file. Keep the Fly configs and Dockerfile
in Git. The app name comes from the environment's Fly config.

Run `pnpm app:release:migrations` before releasing. It fetches remote main and compares
the committed PostgreSQL journal, timestamps and SQL hashes with each direct database
in a read-only transaction. The JSON report identifies the commit, the applied count
and pending tags per target. Canary and Production share one check. A nonzero exit
requires attention. Arrange the separately approved migration process for pending
changes and repeat the check. A history mismatch requires investigation. This
command never applies migrations.

## Run or recover a release

| Command | Result |
| --- | --- |
| `pnpm app:release:doctor` | Check the local Fly CLI and every environment file offline. |
| `pnpm app:release:migrations` | Compare committed main with direct databases. Exit 0 for current, 2 for pending and 1 for an error. |
| `pnpm app:release` | Deploy the fetched `origin/main` commit to Development. |
| `pnpm app:release production` | Deploy the current Production branch alone. Any configured environment name works. |
| `pnpm app:release:full` | Verify Development, then promote by PR and verify each configured branch through Production. |
| `pnpm app:release:status` | Show the last saved stage, commit, image tag and available health results. |
| `pnpm app:release:resume` | Recheck the last release and continue it with unchanged inputs. |

A fresh checkout bootstraps the command with a frozen install if needed.
The runner creates a detached worktree for each target, installs locked
dependencies, stages the environment's secrets and deploys using the existing
package scripts. Uncommitted work and local-only commits stay out of the
release. Add `app:preflight:development` or `app:readiness:development`
scripts for app-specific validation, replacing the suffix for each environment.
Keep those checks read-only and repeatable. Custom deploy scripts must use the
Kernel Fly wrappers and preserve `M5KDEV_RELEASE_IMAGE_LABEL`.

Recognized transient command failures get up to three attempts. The runner
checks for the tagged image before repeating a failed deploy. It polls machine
state, configured checks and the active server's `/healthz` for up to five
minutes. Auto-stopped machines may stay stopped with a zero minimum.
The runner allows an empty PR check list, waits up to 15 minutes for pending
checks and requires the tested head and tree. Reviews and conflicts need
resolution before resuming.

Use a stable Fly CLI at least as recent as 0.5.31, the version verified with quoted
dotenv imports and staged deployments. Put its directory first on PATH. The launcher
reports the selected path and version before starting the runner.

Progress goes to stderr. Success emits JSON on stdout and errors exit nonzero.
The last release journal lives in the common Git directory and is shared by
linked worktrees. It stores a fingerprint of each deployed env file and no
secret values. Starting a new release replaces it. If the source commit or
configuration changed, start a new release. For an interrupted process check
that its PID has exited before removing a stale lock reported by the command.

Use `pnpm app:release:status` after a slow or interrupted release. Each entry in
`timings` records a stage, UTC start and elapsed milliseconds once finished.
Resuming appends attempts and excludes the wait between commands. Health includes
the image digest when Fly reports it for every machine. Mixed digests block promotion.

## Can I promote a single image?

Each environment still builds from the tested tree. Vite embeds public hostnames
and the documentation build can use different URLs. Deploying the Development
digest to Production would keep those values. Keep the environment-specific
configuration hash and reuse the dependency and server layers where the builder
has them. The digest in the journal identifies what ran in that environment.

Changing this policy would require runtime configuration for both browser and
help assets, a review of source-map attribution and a verified registry transfer
by digest. First prove that two sets of configuration can run the exact same
image with correct origins, authentication and telemetry isolation.
