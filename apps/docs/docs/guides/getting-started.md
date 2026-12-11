---
sidebar_label: Create an app
---

# Create your first app

Run a web app on your machine, sign in and open its Posts list. You'll need
Node.js 24 or newer, pnpm and Docker with Compose. The default web starter
includes Auth, Email, Posts, a landing page and public product help.

## 1. Create the project

```sh
pnpm dlx create-m5kdev@0.50.0 my-app --yes
cd my-app
```

The CLI installs dependencies and creates the workspace. Omit `--yes` to
choose Expo, optional features or a different documentation host.
[CLI options](../packages/cli.md#create)

## 2. Start local PostgreSQL

Use the local values from `apps/shared/.env.example` in `apps/shared/.env`.
If the file is missing, copy the example. Then start the database and connection
pool and enable pgvector in the local database.

```sh
docker compose -f apps/shared/compose.yaml up -d --build --wait
docker compose -f apps/shared/compose.yaml exec -T postgres psql -U m5kdev -d m5kdev -c 'CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA public'
```

The app connects through PgBouncer on port 6432 (`DATABASE_URL`). Migrations
connect directly to PostgreSQL on port 5432 (`DATABASE_DIRECT_URL`).

## 3. Prepare the database and start the app

```sh
pnpm --filter ./apps/server drizzle:migrate
pnpm --filter ./apps/server drizzle:seed
pnpm dev
```

For the interactive scaffold with AI enabled, run
`pnpm --filter ./apps/server mastra:init` between migration and seed.
Features that run Workflow jobs also require Redis at the configured `REDIS_URL`.

## 4. Sign in

Open `http://localhost:5173` and use the local demo credentials in the
generated README. After sign-in, the home route shows the Posts list.
If the server cannot reach PostgreSQL, check the two local connection strings
and run `docker compose -f apps/shared/compose.yaml ps`.

To trace a post from the screen to the database, open
`apps/server/src/modules/posts/` and find `PostsModule` in
`apps/server/src/app.ts`. Use the same registration pattern when you
[add another module](../packages/backend.md).
