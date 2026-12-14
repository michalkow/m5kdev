# Upgrade an existing app

Find your installed template version in `.m5kdev.json`. Read the releases
between that version and your target in ascending order. Each guide identifies
affected apps, the steps the updater performs and the checks you run yourself.

From a clean app checkout, preview the target release using its exact CLI
version. For example, to inspect an upgrade to 0.51.0:

```sh
pnpm dlx create-m5kdev@0.51.0 update --dry-run
```

Check the proposed file and catalog changes. Follow the relevant guides before
starting the upgraded server, particularly when a database migration or backfill
is required. Finish with the target CLI’s `doctor --full` and the behavior
checks in each guide. [CLI reference](./packages/cli.md)

## 0.51.0 {#upgrade-0-51-0}

- [Offer an invited workplace before creating an Organization](./guides/v0.51.0-invited-workplace-migration.md)
- [Conversation prompt paths and module filename checks](./guides/v0.51.0-conversation-prompts-migration.md)

## 0.50.0 {#upgrade-0-50-0}

- [Migrate AI generation and native Mastra Memory](./guides/v0.50.0-managed-ai-migration.md)
- [Test plans and Product access](./guides/v0.50.0-test-plan-product-access-migration.md)

## 0.49.0 {#upgrade-0-49-0}

- [Guest Support and requester ownership](./guides/v0.49.0-guest-support-migration.md)

## 0.48.0 {#upgrade-0-48-0}

- [Support documentation search](./guides/v0.48.0-support-documentation-search-migration.md)

## 0.46.0 {#upgrade-0-46-0}

- [Auth lifecycle, File seal columns, and Tag scope](./guides/v0.46.0-lifecycle-columns-migration.md)

## 0.45.6 {#upgrade-0-45-6}

- [HeroUI 3.2.7 toggle composition](./guides/v0.45.6-heroui-toggle-content-migration.md)

## 0.45.3 {#upgrade-0-45-3}

- [Select an Experience by domain](./modules/app/index.md#experiences), [record sign-ins](./modules/auth/index.md#record-successful-sign-ins) or [adopt generated project guidance](./packages/cli.md#agent-instructions). These are additive options.

## 0.45.1 {#upgrade-0-45-1}

- [Localize and host product help](./packages/cli.md#public-product-help). Existing apps retain their hosting choice.

## 0.45.0 {#upgrade-0-45-0}

- [PostHog error tracking migration](./guides/v0.45.0-posthog-error-tracking-migration.md)

## 0.44.0 {#upgrade-0-44-0}

- [Deployment environments migration](./guides/v0.44.0-deployment-environments-migration.md)

## 0.42.0 {#upgrade-0-42-0}

- [PostgreSQL and pgvector migration](./guides/v0.42.0-postgresql-pgvector-migration.md)

## 0.41.0 {#upgrade-0-41-0}

- [Express 5.3.0](./guides/v0.41.0-express-v5-migration.md)

## 0.40.2 {#upgrade-0-40-2}

- [Auth and Workflow boot cycle](./guides/v0.40.2-auth-workflow-cycle-migration.md)

## 0.40.1 {#upgrade-0-40-1}

- [Close, Restore, and Purge](./guides/v0.40.1-close-restore-purge-migration.md)

## 0.40.0 {#upgrade-0-40-0}

- [Inventoried File 1.0](./guides/v0.40.0-inventoried-file-migration.md)

## 0.39.0 {#upgrade-0-39-0}

- [Migrate the MCP catalog to tRPC procedures](./guides/v0.39.0-mcp-trpc-catalog-migration.md)

## 0.38.21 {#upgrade-0-38-21}

- [Organization allowCardlessTrial overlay](./guides/v0.38.21-organization-allow-cardless-trial-migration.md)

## 0.38.20 {#upgrade-0-38-20}

- [Trial days per Price](./guides/v0.38.20-billing-trial-days-per-price-migration.md)

## 0.38.15 {#upgrade-0-38-15}

- [Subscription per Stripe environment](./guides/v0.38.15-subscription-per-stripe-environment-migration.md)

## 0.38.13 {#upgrade-0-38-13}

- [Organization billingExempt overlay](./guides/v0.38.13-organization-billing-exempt-migration.md)

## 0.38.11 {#upgrade-0-38-11}

- [Billing Coupons, sandbox Stripe Customer, and required catalog environment](./guides/v0.38.11-billing-coupon-sandbox-customer-migration.md)

## 0.38.9 {#upgrade-0-38-9}

- [N Prices, frozen Organization currency, and Trial Price at start](./guides/v0.38.9-billing-trial-price-catalog-migration.md)

## 0.38.0 {#upgrade-0-38-0}

- [Organization Stripe paywall and opt-in Seat billing](./guides/v0.38.0-billing-org-paywall-migration.md)

## 0.37.0 {#upgrade-0-37-0}

- [Better Auth 1.7.2](./guides/v0.37.0-better-auth-1.7.2-migration.md)
- [Inbound callback secrets](./guides/v0.37.0-inbound-callback-secrets-migration.md)
- [McpModule and MCP OAuth](./guides/v0.37.0-mcp-oauth-migration.md)

## 0.36.0 {#upgrade-0-36-0}

- [Account claim and Waitlist](./guides/v0.36.0-account-claim-waitlist-migration.md)
- [Email preview gate](./guides/v0.36.0-email-preview-gate-migration.md)
- [Membership at invite](./guides/v0.36.0-membership-at-invite-migration.md)
- [Notification inbox](./guides/v0.36.0-notification-inbox-migration.md)
- [Team drop and unused User payment columns](./guides/v0.36.0-team-drop-migration.md)

## 0.35.0 {#upgrade-0-35-0}

- [Kernel Fly deploy commands](./guides/v0.35.0-kernel-fly-commands-migration.md)
- [Kernel Server events](./guides/v0.35.0-kernel-server-events-migration.md)

## 0.34.0 {#upgrade-0-34-0}

- [Billing trial-ending email](./guides/v0.34.0-billing-trial-ending-email-migration.md)
- [Core Modules and Optional Backend Module packages](./guides/v0.34.0-core-optional-backend-modules-migration.md)
- [Docker, Fly.io, and Node 24](./guides/v0.34.0-fly-deploy-migration.md)
- [Kernel Database commands](./guides/v0.34.0-kernel-database-commands-migration.md)
- [App-owned Mastra agents and Conversation](./guides/v0.34.0-mastra-app-owned-agents-migration.md)

## 0.33.0 {#upgrade-0-33-0}

- [Catalog lockstep and boundary peers](./guides/v0.33.0-catalog-lockstep-migration.md)
- [Kernel Express HTTP shell](./guides/v0.33.0-kernel-express-http-shell-migration.md)
- [Match query](./guides/v0.33.0-match-query-migration.md)

## 0.32.0 {#upgrade-0-32-0}

- [Member ownership](./guides/v0.32.0-memberid-ownership-migration.md)

## 0.31.0 {#upgrade-0-31-0}

- [Managed consumer updates](./guides/v0.31.0-managed-consumer-updates-migration.md)

## Earlier changes by topic

- [Create a verified user from the admin panel](./guides/admin-create-verified-user-migration.md)
- [Adopt a shared role registry](./guides/custom-app-roles-migration.md)
- [Move browser UI imports to Web UI](./guides/frontend-web-ui-split.md)
- [Maintain a pre-0.42 libSQL app](./guides/libsql-resilience-migration.md)
- [Add OpenTelemetry to an existing server](./guides/telemetry-migration.md)
- [Keep user and organization locales in sync](./guides/user-org-locale-migration.md)
