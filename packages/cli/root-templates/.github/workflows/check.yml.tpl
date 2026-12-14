name: check

on:
  push:
    branches: ['**']

permissions:
  contents: read

jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          # Fetch main and full history for migration comparisons.
          fetch-depth: 0
      - uses: pnpm/action-setup@v4
        with:
          version: 10.13.1
      - uses: actions/setup-node@v4
        with:
          node-version: 24
          cache: pnpm
      - run: pnpm install --frozen-lockfile
      # m5k:server:start
      - name: Check new module filenames
        env:
          BASE_REF: ${{ github.ref == 'refs/heads/main' && !github.event.created && github.event.before || 'origin/main' }}
        run: |
          if [[ "$GITHUB_REF" == refs/heads/main && "${{ github.event.created }}" == true ]]; then
            pnpm check:modules
          else
            pnpm check:modules --base "$BASE_REF"
          fi
      # m5k:server:end
      - run: pnpm lint
      - run: pnpm check-types
      - run: pnpm test
      - run: pnpm docs:build
      # m5k:server:start
      - name: Check migrations match table definitions
        # drizzle-kit needs a PostgreSQL URL in its config but never connects for
        # check or generate. No database secret is used.
        env:
          DATABASE_DIRECT_URL: postgresql://ci@127.0.0.1:5432/ci
          DATABASE_SCHEMA: app
        run: |
          pnpm --filter ./apps/server exec drizzle-kit check
          pnpm --filter ./apps/server drizzle:generate
      - name: Check migration history is frozen
        env:
          BASE_REF: ${{ github.ref == 'refs/heads/main' && !github.event.created && github.event.before || 'origin/main' }}
        run: pnpm exec m5kdev-migration-check --folder apps/server/drizzle-postgresql --base "$BASE_REF"
      # m5k:server:end
