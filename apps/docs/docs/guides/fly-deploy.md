---
sidebar_label: Deploy to Fly.io
---

# Deploy a generated app to Fly.io

This guide assumes the default GitHub Actions setup. For an app without Actions,
see [Local releases](./local-releases.md).

Deploy the product server and its web client together. Landing and public product help can ship together or independently, depending on the host selected when you created the app.

## Choose the deployment target {#what-ships}

| Target | Build file | What is served |
| --- | --- | --- |
| Product | `apps/shared/Dockerfile` | Express, API and built web client. Optional server-hosted help under `/documentation`. |
| Landing | `apps/landing/Dockerfile` | Static landing pages and, by default, product help. |
| Standalone help | `apps/docs/Dockerfile` | Static Docusaurus pages on their own Fly app. Only for `--docs-host standalone`. |

Build from the repository root using the generated Dockerfiles and
`.dockerignore`. Images use Node 24 during build. Fly's CLI must be on PATH
for the deploy and secrets wrappers. PostgreSQL lives outside the Fly machine.

## Deploy for the first time {#first-deploy}

1. Create a Fly app for each selected target. Match its name to the relevant
   `fly.*.toml` or `fly.toml`. A landing-hosted help site deploys with Landing.
2. Copy the env examples beside those configs, fill in public origins and
   provider settings, and configure GitHub secrets for the chosen targets.
   [Set up deployment environments](./deployment-environments.md#one-time-setup)
3. For the product, provision PostgreSQL and pgvector and run the **Deploy
   app** workflow on the Development branch. The workflow applies pending
   migrations before deployment. AI-enabled apps also need Mastra initialization.
4. Open `/healthz` on the deployed product and check the web client. For
   bundled help, open the configured `/documentation` URL and a guide directly.

## Supply build and runtime values {#build-secrets-vs-runtime-secrets}

`VITE_*` values are public once compiled into the browser bundle. The deploy
wrapper passes these as build secrets and invalidates the frontend build when
they change. A direct Docker/Fly build also needs the public `VITE_CONFIG_HASH`
build argument. Keep database and provider credentials in runtime secrets.

Use a pooled `DATABASE_URL` for the server and a direct `DATABASE_DIRECT_URL`
for migrations. Import runtime values with `app:secrets:<environment>` or
`landing:secrets` using the selected target's env file.

## Set up GitHub Actions {#github-actions-deployment}

| Deployment | Credentials |
| --- | --- |
| Product | Each GitHub environment holds `FLY_API_TOKEN`, `APP_ENV_FILE` and `DATABASE_DIRECT_URL`. |
| Landing | `FLY_API_TOKEN_LANDING` and `LANDING_ENV_PRODUCTION` repository secrets |
| Standalone docs | `FLY_API_TOKEN_DOCS` and `DOCS_ENV_PRODUCTION` repository secrets |

Generate a deploy token scoped to each Fly app. Commit the lockfile. The
workflow builds from the chosen branch and the paths that affect that target.
Use **Run workflow** to apply a secret change without a source change.
Optional Slack release messages use `SLACK_BOT_TOKEN` and `SLACK_CHANNEL_ID`.

## Understand the image cache {#build-caching-and-runtime-images}

Dependency stages copy the lockfile, workspace configuration, and required app
manifests before installing. Only the selected app and its local dependencies
are installed. A BuildKit cache mount at `/pnpm/store` reuses package downloads
when an install layer needs rebuilding. This cache belongs to the builder;
switching builders or clearing its storage can still cause a cold build.

Keep pnpm settings such as `overrides` in `pnpm-workspace.yaml`. The image omits
the root `package.json` so pnpm does not install root development tools and the
deploy CLI. Existing apps adopting these Dockerfiles must move their root
`pnpm.overrides` entries into the workspace file and regenerate their pnpm
lockfile if needed. Copy any additional install inputs, such as patches or
registry configuration, before the install step; supply registry credentials
through build secrets.

Server compilation, webapp compilation, and production dependency packaging
are separate stages. Server-only source edits do not rebuild the SPA, whose
server imports are type-only. The runtime image copies production dependencies,
compiled server output, and frontend assets into separate layers. Add explicit
copies for any additional runtime assets your app requires. When introducing
local workspace dependencies, add their manifests to the appropriate dependency
stages and their source to the stages that consume or package them.

The landing image contains Caddy and the compiled `dist` files. Its
`apps/landing/Caddyfile` serves on port 8080, compresses responses, and falls back
to `index.html` for client routes. Node and frontend build dependencies remain
in the build stage; `vite preview` is only for local previewing.

The docs image is the same pattern for Docusaurus output: Caddy on port 8080
from `apps/docs/Caddyfile`. Deep links serve their own pages; unknown paths
return the help site's 404 page. Customize the public URL with `VITE_DOCS_URL`
for docs, web, and Landing, and `EXPO_PUBLIC_DOCS_URL` for Expo.

To check cache behavior, compare a no-change build, a server-only edit, a
webapp-only edit, and a public `VITE_*` change on the same builder. Dependency
install layers should stay cached for source/configuration edits, and only the
affected compilation stages should rerun. Check the build log's context transfer
and image push steps separately from Fly machine rollout.

Before starting the product image, provision PostgreSQL and pgvector in `public`,
let the deploy workflow apply the PostgreSQL migration history through the
direct connection, and run `mastra:init` when AI is enabled. Migration is a
GitHub Actions step before deploy, never a runtime auto-migration or a Fly
release command.

Apps still mounting `libsql_data` from before 0.42.0 should remove that volume
only after a verified data transfer. See
[PostgreSQL and pgvector in 0.42.0](/guides/v0.42.0-postgresql-pgvector-migration).

## Keep your Fly configuration during updates {#create-m5kdev-update-and-flytoml}

`create-m5kdev update` **ignores** `**/fly.toml`, `**/fly.*.toml`, `**/.env.production`, and `**/.env.development`.
Existing apps keep their Fly app name, region, and secrets file. Dockerfiles
and `.env.production.example` still merge.

To adopt Fly on an app that never had these files, copy them once from a fresh
scaffold or from this release’s Starter, then edit `app =` and secrets locally.
Update will not invent a `fly.toml` into a customized tree as a merge.

Existing apps on 0.33: [Docker, Fly.io, and Node 24 in 0.34.0](/guides/v0.34.0-fly-deploy-migration).
Apps still shipping Starter `fly-*.mjs` copies: [Kernel Fly deploy commands in 0.35.0](/guides/v0.35.0-kernel-fly-commands-migration).

## Use one origin for API and web {#same-origin-urls}

Production `VITE_APP_URL` and `VITE_SERVER_URL` are operator env (often the
same public origin). The Kernel does not rewrite them.

## Bundle help with the product {#server-hosted-product-help}

Choose `--docs-host server` during creation. The product Dockerfile builds all
documentation locales and copies the output alongside the Webapp; Expo-only
products receive the same help build without a Webapp. The generated server
opts into `documentation: { root: "./documentation" }` in `createBackendApp`.
The Kernel redirects `/documentation` to `/documentation/`, serves guide and
asset URLs, and returns a documentation 404 for unknown help paths before the
Webapp fallback. A missing build directory skips static mounting in development.
Set `VITE_DOCS_URL` to the complete public URL, or let server mode derive it from
`VITE_SERVER_URL`. Build and deploy through the selected Deployment environment's
normal product workflow; help changes trigger that workflow in server mode.
