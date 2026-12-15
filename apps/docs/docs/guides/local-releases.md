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

The runner does not check for pending migrations. Ensure each schema is
compatible before release. Local mode omits the workflow that normally applies
migrations. If a hosted migration is needed, arrange the approved deployment
workflow before releasing. Canary shares Production data.

## Run or recover a release

| Command | Result |
| --- | --- |
| `pnpm app:release:doctor` | Validate local files for every configured environment without contacting Fly or GitHub. |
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

Progress goes to stderr. Success emits JSON on stdout and errors exit nonzero.
The last release journal lives in the common Git directory and is shared by
linked worktrees. It stores a fingerprint of each deployed env file and no
secret values. Starting a new release replaces it. If the source commit or
configuration changed, start a new release. For an interrupted process check
that its PID has exited before removing a stale lock reported by the command.
