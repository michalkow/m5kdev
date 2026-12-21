---
sidebar_label: Release environments
---

# Promote a release

This guide assumes the default GitHub Actions setup. For an app without Actions,
see [Local releases](./local-releases.md).

Each product environment builds from a Git branch. Start in Development, test the change and promote the same tree through the environments your app uses.

| Environment | Branch | Database | Schedulers |
| --- | --- | --- | --- |
| Development | `main` | Development branch | On |
| Staging, optional | `staging` | Separate branch derived from Production | On |
| Canary, optional | `canary` | **Shared with Production** | Off |
| Production | `production` | Production branch | On |

## Release an app {#releasing}

1. Merge the feature into `main`. GitHub Actions resolves the environment,
   migrates its database through the direct URL, then builds and deploys
   Development. Check the changed behavior there.
2. Open a Promotion PR from that branch into the next configured branch.
   Use a merge commit so the deployed tree can be traced to its source.
3. Check the deployed release before promoting again. With only the default
   environments, the next branch after `main` is `production`.

On Canary, the migration already changes the Production database. Workers
process real data. Make schema changes compatible with the code currently in
Production. Ship a drop or rename in a later release.

## Set up the environment {#one-time-setup}

The generated app's `docs/deployment.md` lists the exact branches, app names
and secrets for its selected environments. Set up the Fly apps, database
branches, Redis, GitHub environments and branch protections before promoting.

### 1. Neon (PostgreSQL)

1. Create one Neon project, in a region close to your Fly region.
2. Use the default branch as `production`. Create a `development` branch.
3. On each branch, enable pgvector in `public`:
   `CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA public;`
4. For each branch, note two connection strings:
   - **Pooled** (PgBouncer, transaction mode): `DATABASE_URL`.
   - **Direct** (not pooled): `DATABASE_DIRECT_URL`. Migrations use it.

Development never connects to the Production branch.

### 2. Upstash (Redis)

1. Create one Redis database. Every environment shares it. The BullMQ prefix
   `<APP_SLUG>-<APP_ENV>` keeps their queues apart, so `APP_ENV` and `APP_SLUG`
   must be right in every env file.
2. Turn **eviction off**. BullMQ loses jobs when Redis evicts keys.
3. Idle BullMQ workers and queue listeners keep polling in every environment.
   Upstash bills per command, so compare the fixed-price plans with
   pay-as-you-go.
4. Use the `rediss://` URL as `REDIS_URL` in every env file.

### 3. Fly apps

```sh
fly apps create <app-slug>-development
fly apps create <app-slug>-production
```

Each app has its own config: `apps/shared/fly.development.toml` and
`apps/shared/fly.production.toml`. Pick the region (`primary_region`) to match
Neon. Use `path = "/livez"` in each recurring Fly HTTP check. An existing
app can switch the path once its backend serves `/livez`. The CLI preserves
existing Fly configs on update.

- `GET /livez` returns HTTP 200 with the status and environment when the
  server responds. It skips PostgreSQL so idle databases can suspend.
- Use `GET /healthz` during deployment to verify database access. It returns
  HTTP 200 when PostgreSQL answers and 503 when it is unavailable. Fly can
  still route traffic to a live server during a database outage.

Create one deploy token per app:

```sh
fly tokens create deploy --app <app-slug>-development
fly tokens create deploy --app <app-slug>-production
```

### 4. Env files

Copy each example and fill it in. Keep the filled-in files out of Git.

```sh
cp apps/shared/.env.development.example apps/shared/.env.development
cp apps/shared/.env.production.example apps/shared/.env.production
```

Each file sets its own `APP_ENV` (`development` or `production`). Each uses that
environment's database URLs, `REDIS_URL`, its public `VITE_APP_URL` and
`VITE_SERVER_URL`, and a separate `BETTER_AUTH_SECRET`. Outside `local`, the
server refuses to boot when any of these is missing.

### 5. GitHub environments and secrets

In **Settings → Environments**, create `development` and `production`. Add
these secrets to **each** environment:

| Secret | Value |
| --- | --- |
| `FLY_API_TOKEN` | The deploy token for that environment's Fly app. |
| `APP_ENV_FILE` | The full contents of that environment's filled-in env file. |
| `DATABASE_DIRECT_URL` | That environment's direct Neon URL. Only the migrate step sees it. |

Under **Deployment branches**, allow only `main` for `development` and only
`production` for `production`. Add required reviewers to `production` if
deploys should wait for approval.

After changing a secret, run the **Deploy app** workflow on that branch to apply
it.

### 6. Branches and protection

1. Create the `production` branch from `main` and push it.
2. Protect `main` and `production`:
   - require a pull request, and block direct pushes and force pushes;
   - on `production`, require the **Promotion PR** status check.
3. In **Settings → General → Pull Requests**, allow merge commits. Merge
   Promotion PRs with a **merge commit**; never squash or rebase them. Feature
   PRs into `main` may squash.

### Staging

Staging rehearses a release on its own copy of Production data.

1. In Neon, create a `staging` branch **from `production`**, never from
   `development`.
2. Before a rehearsal, reset it from `production` in Neon. A reset overwrites
   Staging's data and schema, so keep nothing on Staging that only lives there.
   If Production holds personal data, mask it before testers or external
   services see it.
3. `fly apps create <app-slug>-staging`, then
   `fly tokens create deploy --app <app-slug>-staging`.
4. `cp apps/shared/.env.staging.example apps/shared/.env.staging`, using the
   Staging branch's URLs.
5. Create the GitHub environment `staging` with the same three secrets. Allow
   only the `staging` branch to deploy to it.
6. Create and protect the `staging` branch, and require the **Promotion PR**
   check on it.

Schedulers run on Staging, so test recurring jobs here.
### Canary

Canary runs the next release against the **Production database** before
Production gets it.

- Canary's deploy migrates the Production database. Production's own deploy
  then finds nothing pending.
- Its workers run and write real Production data. Its schedulers stay off
  (`APP_ENV=canary`), so recurring jobs run only once, from Production.
- Use test accounts. Anything you do on Canary changes Production data.
- Do not trigger jobs with a deterministic job id (`id` on a Workflow job) on
  Canary yet. Workflow rows are still unique by job id alone, so a deterministic
  id Production has already used cannot also be recorded by Canary: the job
  runs, but its Workflow row write fails and is logged. Random-id jobs are fine.
  A later m5kdev release drops that constraint (michalkow/m5kdev#59).

1. `fly apps create <app-slug>-canary`, then
   `fly tokens create deploy --app <app-slug>-canary`.
2. `cp apps/shared/.env.canary.example apps/shared/.env.canary`, using
   **Production's** database URLs. Give Canary its own `VITE_APP_URL` and
   `VITE_SERVER_URL`.
3. Create the GitHub environment `canary` with the same three secrets. Its
   `DATABASE_DIRECT_URL` is Production's. Allow only the `canary` branch to
   deploy to it, and consider required reviewers, since it migrates Production.
4. Create and protect the `canary` branch, and require the **Promotion PR**
   check on it.

## Roll back a deployment {#rollback}

A rollback redeploys earlier code. The schema is never rolled back, which is
why every migration must stay compatible with the previous release.

- **Normal path:** revert the change on `main`, then promote it.
- **Emergency:** redeploy a previous image without migrating:

  ```sh
  fly releases --app <app-slug>-production --image
  fly deploy --config apps/shared/fly.production.toml --image <previous image>
  ```

  Then fix forward on `main`.

## Rebuild a disposable Development database {#rebuilding-development}

Several branches can migrate the shared Development database, so it can drift
from `main`. To rebuild it:

1. Set `DATABASE_DISPOSABLE=true` in the env file that points at Development.
   Never set it for Production.
2. Run `pnpm --filter ./apps/server drizzle:rebuild`. It drops the app schema and
   migration history, then re-applies every migration. It keeps the Mastra and
   vector schemas.
3. Run `pnpm --filter ./apps/server drizzle:seed`.

## Run a manual deploy {#manual-deploys}

`pnpm app:deploy:<environment>` and `pnpm app:secrets:<environment>` still
work from a clean checkout of that environment's branch. A manual deploy
**does not migrate**. Run the **Deploy app** workflow instead whenever you
can.
