---
sidebar_label: Billing
---

# Billing and product access

Bill an organization through Stripe. Its owner opens Checkout or the Billing Portal. Members receive access according to the organization’s effective plan and their own resource grants.

## Take a payment

1. Define a shared Plan with a product for each supported currency and a
   Price for each billing interval. Keep separate Stripe ids for sandbox and
   production. [Configure the catalog](#plan-configuration)
2. Resolve the catalog for the environment and register Billing alongside Email.
   Export both `subscriptions` and `billingTestPlanAssignments` in the app
   schema and apply the generated migration before the new server starts.
3. As the organization owner, call `billing.startCheckout` with a catalog
   `priceId`, then navigate to the returned `url`. Register
   `POST /stripe/webhook` with Stripe so the Subscription stays in sync.
4. Read `billing.getActiveSubscription` in the organization context. Once a
   subscription is open, use the Portal for plan and payment changes.

## Configure the plan catalog {#plan-configuration}

Start with one sandbox plan and one monthly price. Replace the example ids
with a product and recurring price from your Stripe test account.

```ts
import type { StripePlansConfig } from "@m5kdev/commons/modules/billing/billing.types";
import { getEnvironmentPlans } from "@m5kdev/commons/modules/billing/billing.utils";

const plans: StripePlansConfig = {
  defaultCurrency: "usd",
  production: [],
  sandbox: [{
    name: "pro",
    products: {
      usd: {
        id: "prod_example",
        prices: [{ priceId: "price_example", interval: "month", intervalCount: 1 }],
      },
    },
  }],
};
const resolved = getEnvironmentPlans(plans, "sandbox");
```

Add the production catalog before accepting live payments. Each organization
keeps the currency selected at creation. A plan may offer several currencies
and billing intervals. Seat billing is off by default. When you enable it, set
the trial seat count for each Trial Plan and configure any non-billable roles.

### Offer a trial {#trial-price-at-sign-up}

Set `trialPlanName` to a map of currency to plan name. For a cardless trial,
set `defaultPriceId` on the trial product. With `trialRequiresPaymentMethod`
enabled, the owner starts the trial at Checkout. A per-price `freeTrialDays`
overrides the plan's `freeTrial.days`. Zero disables the trial for that price.

A landing page can link to signup with `?price=<priceId>`. A valid trial
price determines the currency and is retained in Stripe Customer metadata.
When the price is absent or invalid, the app uses the configured default.

## Register Billing {#registration}

```ts
import Stripe from "stripe";
import { createBackendApp } from "@m5kdev/backend/app";
import { BillingModule } from "@m5kdev/backend/modules/billing/billing.module";
import { EmailModule } from "@m5kdev/backend/modules/email/email.module";
import { AuthModule } from "@m5kdev/backend/modules/auth/auth.module";

createBackendApp(config, [
  new EmailModule(templates),
  new AuthModule(),
  new BillingModule({ stripe: new Stripe(process.env.STRIPE_SECRET_KEY!) }, resolved),
]);
```

Here `templates` is the app’s Email registry and `resolved` is the environment-specific catalog above. Supply the app’s Auth configuration for authenticated billing routes.

## Check organization entitlements {#organization-entitlements}

Check Capabilities before performing a paid operation, then enforce the resource Grant. Use the same keys to display the feature in the client. [Define Bundles and protect a procedure](./access.md#organization-entitlements)

## Open Checkout with product branding {#contextual-checkout-presentation-and-returns}

For a simple checkout, use the session defaults. Customize branding, tax collection and return destinations on the server. [Customize Checkout](./checkout.md#contextual-checkout-presentation-and-returns)

## Open the Portal and send trial-ending mail {#contextual-portal-and-trial-ending-mail}

Open the Portal for an existing subscription. For trial-ending email, choose the Experience before generating the Portal link. [Configure Portal returns and email](./checkout.md#contextual-portal-and-trial-ending-mail)

## Manage internal test plans and product access {#internal-test-plans-and-product-access}

A platform admin can assign a Test plan to an organization in one billing environment. The independent Stripe subscription continues to determine charges. [Assign a Test plan and inspect product access](./access.md#internal-test-plans-and-product-access)

## Mount the plan and invoice screens {#frontend-and-ui}

Wrap billing-aware product routes in `BillingPaywallProvider` (it wraps
`BillingProvider`) and read state with `useSubscription`. When the Plan page
shows, the wrap adds Organization Select, the impersonation banner, and a link
to Admin panel (`/admin`) for User-role admin on their own session. Do not put
`AuthAdminRouter` inside that wrap. There is no session skip of the paywall;
`skipPlanCheck` still bypasses it for the whole app and ignores `billingExempt`.
`BillingProvider` reads authoritative effective access and queries the actual Subscription only for subscription-backed access. Test-plan and legacy access do not fabricate a Subscription; `useSubscription().data` is null for those overrides. When
`ownerMustAddPaymentMethod` is true, `BillingPaywallProvider` shows a full-page
Billing Portal prompt instead of the app.

Product chrome that depends on Capabilities wraps `EntitlementProvider` and
`EntitlementGate`. `skipPlanCheck` does not force Capabilities allowed; the
snapshot and `.requireEntitlements` remain the authority. `billingExempt`
Organizations retain organization-wide catalog rights until migrated, but snapshots still apply an explicitly configured Experience product ceiling.

`@m5kdev/web-ui` provides `BillingRouter` with
`BillingPlanSelect` (1..N Plans), `BillingSinglePlanSelect`, `BillingInvoicePage`,
and `BillingBetaPage`. Pass Organization currency (frozen at create). When Trial
requires a payment method, pass `trialRequiresPaymentMethod` and the resolved
Trial Plan name so the Plan page Checkouts that Plan (default Price skips the
interval picker). `BillingPlanSelect` reads `billing.getTrialPriceId` and shows
the Price picked at sign-up instead of the default; `BillingSinglePlanSelect`
takes it as `trialPriceId`. Badge and CTA follow the displayed/selected Price:
no trial days means no “N-day Trial” / “Start Trial”; the CTA is Subscribe and
Checkout omits `trial_period_days`. `AuthPublicSignupRoute` reads `?price=`; pass
`trialPriceId` when rendering `AuthPublicSignupForm` or `AuthPublicProviders`
yourself. Billing Module admin row actions are a 3-dot menu; Skip
subscription check stays a Switch. Disable credit card check is a Switch only
when the catalog requires a card; pass `trialRequiresPaymentMethod` into
`BillingAdminRouter`.

The admin sidebar lists Users, Organizations and optional Waitlist first. Apps
that register Billing can add its link and route at the router composition point.

```tsx
import { CreditCard } from "lucide-react";

AuthAdminRouter({
  enableWaitlist: true,
  extraLinks: [{ label: "Billing", to: "/admin/billing", icon: <CreditCard /> }],
  extraRoutes: BillingAdminRouter({
    plans: resolved.plans,
    trialRequiresPaymentMethod: resolved.trialRequiresPaymentMethod,
  }),
})
```

Starter does not register BillingModule; omit those props unless the app does.
Do not register admin links at import time. Compose `AuthAdminRouter` at the
router level, outside `BillingPaywallProvider`, so Admin panel is reachable
without an ACCESS_STATUS Subscription.

## HTTP routes {#http-routes}

Browser Checkout and Portal routes live under `/stripe`. Configure Stripe to send signed events to `POST /stripe/webhook`. [HTTP route table](./api.md#http-routes)

## tRPC procedures {#trpc-procedures}

Use `billing.startCheckout` and `billing.startPortal` for authenticated browser starts. The admin procedures take an explicit organization id. [Procedures and permissions](./api.md#trpc-procedures)

## Server-side operations {#service}

Use `BillingService` for trial, subscription, invoice and webhook operations from your backend. [Server-side methods](./api.md#service)

## Environment variables {#environment}

`STRIPE_WEBHOOK_SECRET` for webhook verification; the Stripe client itself is
constructed in app code with your secret key. Include
`customer.subscription.trial_will_end` on the Dashboard endpoint that posts to
`POST /stripe/webhook` if you want the Trial warning.
