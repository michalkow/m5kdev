# {{APP_NAME}}

{{APP_DESCRIPTION}}

## Workspace

- `apps/docs` contains public product help in every configured app locale.
- `apps/landing` contains the public marketing site (one page) and its Fly adapter.
// m5k:server:start
- `apps/shared` contains shared contracts, constants, and the product Deploy home (Dockerfile, `fly.toml`).
- `apps/server` contains the Express, Better Auth, Drizzle, and tRPC backend.
- `apps/email` contains the email templates and local delivery registry used by the starter.
// m5k:server:end
// m5k:webapp:start
- `apps/webapp` contains the Vite, React Router, HeroUI, and `nuqs` frontend.
// m5k:webapp:end
// m5k:expo:start
- `apps/expo` contains the Expo (React Native) client.
// m5k:expo:end

## Getting Started

```sh
pnpm install
pnpm dev
```
// m5k:server:start

Then migrate and seed the local database:

```sh
pnpm --filter ./apps/server drizzle:migrate
pnpm --filter ./apps/server drizzle:seed
```

The starter uses PostgreSQL through PgBouncer and writes local auth emails to `apps/server/.emails`. Start `docker compose -f apps/shared/compose.yaml up -d --build`, configure runtime `DATABASE_URL` and direct `DATABASE_DIRECT_URL`, and provision pgvector in `public` before migration/initialization.
Database tables are registered in `apps/server/src/schema.ts`; `src/drizzle.schema.ts` adds schema metadata for migration generation. After changing any `*.db.ts`, the maintainer runs `drizzle:generate`, reviews the output, then runs `drizzle:migrate`.
// m5k:ai:start
Run `pnpm --filter ./apps/server mastra:init` after migrations and before seed or runtime startup. App migrations own `app`; Mastra owns `mastra` and the embedding adapter owns `vectors`.

### Use AI from the app

Set `OPENROUTER_API_KEY` in `apps/shared/.env`. In apps with the web client, sign in and open **Conversation** to stream a reply from the native Mastra Agent. Review its instructions and Memory policy in `apps/server/src/modules/conversation/prompts/conversation.prompt.ts`. The server binds semantic recall, observation and reflection to metered models.

To try direct structured generation, run:

```sh
pnpm --filter ./apps/server ai:extract-links "Read the guide at https://example.org/guide"
```

This command calls OpenRouter and records usage as a platform task. Its prompt file defines the model-facing structure, local HTTP(S) URL validation and one repair attempt. User-facing calls take attribution from the signed-in actor.

To enforce monthly limits configured through the AI allowances API, set `AI_ENFORCE_ALLOWANCES=true` before starting the server. Limits are unlimited until configured. Set per-scope default USD amounts in `AIModule.options.allowances` when the app needs them.
// m5k:ai:end

## Demo Credentials

- Email: `admin@{{APP_SLUG}}.local`
- Password: `password1234`

After sign-in, the index route (`/`) is the Posts list.
// m5k:server:end

## Typical Commands

```sh
pnpm dev
pnpm build
pnpm check-types
pnpm lint
```

## Changesets

Changesets is installed as a root development dependency and configured for the
private packages in this workspace. Record a change with the local CLI:

```sh
pnpm cs:add
```

Select the affected packages, choose a version bump, and write a short summary.
Commit the generated `.changeset/*.md` file with your code. To prepare versions
and package changelogs from pending changesets:

```sh
pnpm cs:version
pnpm install
```

Review and commit the updated package versions, `CHANGELOG.md` files, lockfile,
and removed changeset files together. Packages remain private; these commands
do not publish, create Git tags, or commit for you. See `.changeset/README.md`
for the workflow and `.changeset/config.json` for configuration.

## Product help

`pnpm docs:dev` runs the public help site at `http://localhost:3001`.
`pnpm docs:build` checks links and writes static files to `apps/docs/build`;
`pnpm docs:serve` previews that build. Development serves one locale at the
root URL; use `pnpm docs:dev -- --locale en-GB` to edit another locale, and the
full build/serve commands to preview language switching. The product's **Help** link opens this
site without requiring sign-in. Guides live in `apps/docs/docs/` and describe
what people can do in this app, using plain language and actual screen labels.
Keep them current with feature changes; see `docs/agents/product-documentation.md`.

Documentation is bundled with Landing at `/documentation` by default, so
`pnpm landing:deploy` deploys both. During installation choose
`--docs-host landing|server|standalone` (or answer the hosting prompt).
// m5k:server:start
Server mode includes help in each product Deployment environment; deploy it with
`pnpm app:deploy:<environment>`.
// m5k:server:end
Landing-only apps choose Landing or standalone.
The selected host is recorded in `.m5kdev.json` and `apps/documentation.ts`.
Existing apps without a recorded host keep their standalone deployment on update.

For a custom domain or path, set the same absolute `VITE_DOCS_URL` in the docs
and client build environments; Expo uses `EXPO_PUBLIC_DOCS_URL`. Include the
`/documentation/` suffix for bundled hosting. Server mode can derive the origin
from `VITE_SERVER_URL`. Standalone mode retains `apps/docs/Dockerfile` and its
independent workflow, or you can copy `apps/docs/build` to any static web server.
The standalone image includes build-generated Caddy routes for the configured
base path; it needs no runtime environment variable for that path.
For a physical phone in development, use a reachable LAN URL on port 3001.

Locales live in `apps/locales.ts`. Docusaurus builds every supported locale,
including regional variants, and rejects missing guide translations. The language
menu switches help language; product Help links retain the active app language.

## Managed framework updates

This app records its generated baseline in `.m5kdev.json`. The updater is run
explicitly from the package registry and is not installed as an app dependency:

```sh
pnpm dlx create-m5kdev@<version> doctor
pnpm dlx create-m5kdev@<version> update --dry-run
pnpm dlx create-m5kdev@<version> update
```

Update runs read-only preflight automatically and reports source application
separately from verification. After applying the relevant manual/conditional
guide steps, run `pnpm dlx create-m5kdev@<version> doctor --full` and verify the
affected paths. See `docs/agents/upgrades.md` for the workflow and the
Verified / Configured but untested / Blocked evidence categories.

Use an exact target version in CI and when coordinating an upgrade. Existing
projects without `.m5kdev.json` can enroll at their current compatible baseline
with `pnpm dlx create-m5kdev@<version> init`.

## Deploy (Fly.io)

The Dockerfile is the portable image. Fly is the adapter this starter ships.
Each Deployment environment has its own Fly config (`apps/shared/fly.development.toml`,
`apps/shared/fly.production.toml`, `apps/landing/fly.toml`, and `apps/docs/fly.toml`); `create-m5kdev update`
ignores them so your app names and regions stay yours.

`.env*` files are excluded from the image. Copy the examples, then pass values
as Fly **build secrets** and **runtime secrets**.

```sh
cp apps/docs/.env.production.example apps/docs/.env.production
cp apps/landing/.env.production.example apps/landing/.env.production
// m5k:server:start
cp apps/shared/.env.production.example apps/shared/.env.production
# fill in URLs, BETTER_AUTH_SECRET, REDIS_URL, …

fly apps create {{APP_SLUG}}-production
// m5k:github-actions:start
pnpm app:secrets:production
pnpm app:deploy:production
# Development: the same with .env.development, {{APP_SLUG}}-development, and
# app:secrets:development / app:deploy:development
// m5k:github-actions:end
// m5k:local-deploy:start
# Complete docs/deployment.md setup before releasing from the remote branch.
pnpm app:release production
// m5k:local-deploy:end

// m5k:server:end
fly apps create {{APP_SLUG}}-landing
pnpm landing:secrets
pnpm landing:deploy

fly apps create {{APP_SLUG}}-docs
pnpm docs:deploy
# Optional: keep one docs machine rather than Fly's initial redundant pair.
fly scale count 1 --app {{APP_SLUG}}-docs
```

`docs:deploy` builds and deploys the help site independently. Its runtime is
Caddy serving static files on a shared CPU with 256 MB RAM, stopping when idle.
It needs no database, Redis, volume, or runtime secrets. Its `.env.production`
contains only public build configuration; the deploy command passes it through
the Kernel's build-secret mechanism. Deep links serve their own pages and
unknown paths return the help site's 404 page.

`landing:deploy` reads that app’s `.env.production` and forwards every key as
`fly deploy --build-secret` via Kernel bins (`m5kdev-fly-deploy` /
`m5kdev-fly-secrets`). A missing env file errors with a copy-the-example
message. The wrapper also passes a cache key for public `VITE_*` values, so
configuration changes rebuild the frontend without invalidating dependency
installation. Direct Docker/Fly builds must supply `VITE_CONFIG_HASH` themselves.

Docker installs dependencies from manifests before copying source, and reuses
downloads through a BuildKit pnpm store cache. Keep pnpm overrides in
`pnpm-workspace.yaml`; root development tooling is excluded from the images.
If you add local workspace dependencies or install inputs such as patches, add
their files to the appropriate Docker stages. The landing runtime serves only
compiled assets with Caddy (`apps/landing/Caddyfile`), including SPA route fallback.
// m5k:server:start
`app:deploy:<environment>` does the same for the product image. Provision provider-neutral
PostgreSQL with pgvector in `public` and a transaction-mode PgBouncer endpoint.
Set `DATABASE_URL` to the runtime pool and `DATABASE_DIRECT_URL` to the direct
database endpoint. App migrations own `app`; Mastra owns `mastra` and vectors
use `vectors`. Run reviewed app migrations and, when AI is selected, `mastra:init`
through direct connections before starting the server. Redis and database URLs
are server secrets, not image layers. The product Fly configs (one per environment) have no `[[mounts]]`:
PostgreSQL is hosted outside the Fly machine, so do not create a volume.
// m5k:server:end

// m5k:github-actions:start
## GitHub Actions deployment

Pushes to `main` deploy only the affected Fly app:

- `.github/workflows/deploy-docs.yml` deploys changes in `apps/docs/**`.
- `.github/workflows/deploy-landing.yml` deploys changes in `apps/landing/**`.
// m5k:server:start
- `.github/workflows/deploy-app.yml` deploys changes in `apps/server/**`,
  `apps/shared/**`, or `apps/email/**`. A push to `main` deploys Development; a
  push to `production` (a merged Promotion PR from `main`) deploys Production.
  Each run first migrates that environment's database, then deploys.
// m5k:server:end
// m5k:webapp:start
  Changes in `apps/webapp/**` also deploy the product app, which serves the baked SPA.
// m5k:webapp:end

Root package, lockfile, workspace, `.npmrc`, and `.dockerignore` changes deploy
all available targets. Editing a workflow deploys its target. Each workflow
also has a **Run workflow** button in GitHub Actions; select `main`. Other
branches do not deploy. Deploys to each target run one at a time.

Before enabling deployment:

1. Run `pnpm install` and commit `pnpm-lock.yaml`; CI uses a frozen lockfile.
2. Create the Fly apps as shown above and commit their configured `fly.toml`
   files. Provision required services before the first deployment.
3. In GitHub **Settings → Secrets and variables → Actions**, add these
   repository secrets:

| Secret | Value |
| --- | --- |
| `FLY_API_TOKEN_DOCS` | App-scoped deploy token for `{{APP_SLUG}}-docs`. |
| `DOCS_ENV_PRODUCTION` | Standalone mode only: complete contents of `apps/docs/.env.production` (`VITE_DOCS_URL`). |
| `FLY_API_TOKEN_LANDING` | App-scoped deploy token for `{{APP_SLUG}}-landing`. |
| `LANDING_ENV_PRODUCTION` | Complete contents of your filled-in `apps/landing/.env.production`. |
| `SLACK_BOT_TOKEN` | Optional. Bot User OAuth Token (`xoxb-...`) for release pings. |
| `SLACK_CHANNEL_ID` | Optional. Channel ID (`C...`) for `[{{APP_SLUG}}]: Published app\|landing v…` messages. |
// m5k:server:start
// m5k:server:end

// m5k:server:start
The product app uses **GitHub environments** named `development` and
`production` (Settings → Environments). Add these secrets to each environment:

| Environment secret | Value |
| --- | --- |
| `FLY_API_TOKEN` | App-scoped deploy token for `{{APP_SLUG}}-<environment>`. |
| `APP_ENV_FILE` | Complete contents of that environment's filled-in `apps/shared/.env.<environment>`. |
| `DATABASE_DIRECT_URL` | Direct (non-pooled) PostgreSQL URL of that environment's database. Only the migrate step sees it. |
// m5k:server:end

Create each token locally with `fly tokens create deploy --app <fly-app-name>`
and store the full output as its corresponding GitHub secret. See
[Fly's GitHub Actions setup](https://fly.io/docs/launch/continuous-deployment-with-github-actions/).
Use the actual Fly names if you customized `fly.toml`.

The workflows temporarily write the env files, import runtime secrets where needed, then run
the existing deploy commands with build secrets and the public Vite cache key.
They remove the env files afterward; never commit production env files.
After changing a GitHub secret, manually run the affected workflow to apply it.
// m5k:server:start
The deploy workflow's migrate job applies pending migrations before each deploy.
Optional Mastra initialization remains an explicit operator step.
// m5k:server:end
// m5k:github-actions:end
// m5k:local-deploy:start
## Local product releases

Run `pnpm app:release:doctor` to validate your local files, then
`pnpm app:release` for Development or `pnpm app:release:full` to promote
through Production. See [local setup and recovery](docs/deployment.md).
No generated GitHub Actions workflows are installed. Run checks locally.
Use the separate Landing and documentation commands for independent targets.
// m5k:local-deploy:end
