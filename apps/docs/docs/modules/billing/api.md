# Billing API reference

Use the HTTP routes for hosted browser flows and incoming Stripe events. Use tRPC for app screens. The server-side service also exposes operations for trusted app code.

## HTTP routes {#http-routes}

Mounted under `/stripe` by `BillingModule`.

| Route | Purpose |
| --- | --- |
| `GET /stripe/checkout/:priceId` | Redirect to a Stripe Checkout session (Owner) |
| `GET /stripe/portal` | Canonical domain-local Portal start (live Owner) |
| `GET /stripe/portal/return` | Signed browser/communication Portal return and original-resource reconciliation |
| `GET /stripe/success` | Validated correlated Checkout return and Subscription sync; narrow raw convenience only in shorthand mode |
| `GET /stripe/cancel` | Validated Checkout cancellation navigation |
| `POST /stripe/webhook` | Stripe Subscription webhook (raw body, verified with `STRIPE_WEBHOOK_SECRET`). This is Billing, not [Inbound callback](/modules/webhook). |

Stripe delivers events for the entire Stripe account. After signature verification,
Billing acknowledges an event with HTTP 200 when its Customer is not linked to an
Organization in the current Stripe environment. It does not synchronize a
Subscription or send a Trial warning for that Customer. This also applies to a
Customer linked only in the other environment. Database lookup failures and sync
failures for linked Customers still return HTTP 500 so Stripe can retry. Explicit
`syncStripeData` calls continue to require a linked Organization and return
`NOT_FOUND` when there is none.

Missing, malformed, mismatched, or expired webhook signatures are rejected with
HTTP 400 before any billing processing. Signature verification failures are logged
as client errors, without reporting an internal exception to PostHog. If a genuine
Stripe delivery receives HTTP 400, check the endpoint's `STRIPE_WEBHOOK_SECRET` and
that the raw request bytes are preserved. A missing server-side webhook secret or
an unexpected verification failure still returns HTTP 500 and is reported.

## tRPC procedures {#trpc-procedures}

Organization-scoped.

| Procedure | Description |
| --- | --- |
| `billing.startCheckout` | Owner browser mutation taking catalog `priceId` and optional local `returnPath`, returning `{ url }`; supports a configured shared API Origin |
| `billing.startCheckout` / `billing.startPortal` | Authenticated browser POST starts with domain inputs and validated Experience/Origin |
| `billing.getActiveSubscription` | Current accessible Subscription or `null`. Includes `ownerMustAddPaymentMethod` for the Owner after a consumed cardless Trial when the catalog requires a card, the switch is off, status is `trialing`, and there is no default payment method |
| `billing.getEntitlements` | Organization Entitlement snapshot (allowed Capability keys and per-key reasons). Query identity includes Organization id |
| `billing.getTrialPriceId` | Trial Price picked at sign-up (from Stripe Customer metadata) or `null` |
| `billing.listInvoices` | Stripe invoices for the Organization Customer |

AdminActor (`adminProcedure`). Input includes `organizationId` because the
AdminActor is not in that Organization.

| Procedure | Description |
| --- | --- |
| `billing.listAdminOrganizationBilling` | Catalog `environment` plus Organizations with Stripe Customer, currency, default Trial days, `billingExempt`, `allowCardlessTrial`, Subscription, and Coupon |
| `billing.listAdminCoupons` | Valid Coupons in the Stripe account |
| `billing.createAdminCustomer` | Create the Stripe Customer when missing (Owner email) |
| `billing.setAdminOrganizationCurrency` | Set currency only when it is null (owned-Organization lock applies) |
| `billing.setAdminBillingExempt` | Deprecated compatibility API. New UI exemptions are disabled; existing ones can be cleared after migration |
| `billing.setAdminAllowCardlessTrial` | Set `allowCardlessTrial` (Disable credit card check). Card-on catalogs only; starts at most one cardless Trial per Stripe environment |
| `billing.createAdminSubscription` | Catalog Price plus a Trial (`trialDays`) or a Coupon (`couponId`) when there is no Subscription; no card requires one of them (Coupon at 100%) |
| `billing.applyAdminCoupon` | Apply or replace the single Coupon on the Subscription |
| `billing.removeAdminCoupon` | Clear the Coupon (never cancels) |
| `billing.cancelAdminSubscription` | Cancel immediately or at period end |

## Server-side operations {#service}

`BillingService` implements the sync-from-Stripe pattern:

- `createOrganizationHook` — Stripe Customer on the Organization; optional Trial on the sign-up Trial Price, or the default Price for Organization currency, when a card is not required and `resolveTrialDays` for that Price is defined. If that Price has no trial days, Kernel skips Trial start (same fail-open as no Trial Plan) instead of creating a paid Subscription without a card.
- `trialPriceCurrency` — currency of a Trial Plan Price, or `undefined`; Auth uses it to set Organization currency from `User-Price-Id` ahead of `User-Currency`.
- `createCheckoutSession` / `createBillingPortalSession` — Stripe-hosted flows
  (Owner only; Checkout refused while an open Subscription exists in this
  environment). When Trial
  requires a payment method, Checkout sets `trial_period_days` from
  `resolveTrialDays` for the Checkout Price (omit when that Price has no trial
  days) and `payment_method_collection: always`.
- `getActiveSubscription`, `listInvoices` — Organization-scoped reads. Access
  includes current-environment `active`, `trialing`, and `past_due`. A sandbox
  ACCESS_STATUS does not grant production (ADR-0024).
- `evaluate`, `requireAll`, `snapshot` — Organization Entitlements from the
  the selected Test plan, legacy exemption or qualifying current-environment Subscription. Experience-bound calls apply the product ceiling; neutral calls omit it. Unknown Capability keys error. Jobs call `requireAll` with trusted Experience context when appropriate.
- `adjustBillableSeats` — Seat billing quantity (no-op when Seat billing is off).
- `cancelOrganizationSubscription` — cancel in Stripe, keep the Customer.
- AdminActor Billing Module admin (ADR-0022, ADR-0023): list Organizations and Coupons,
  create a Stripe Customer, set Organization currency when it is null, create a
  Subscription on a catalog Price with either a Trial (Admin-entered days,
  pre-filled from `resolveTrialDays` for the selected Price) or a Coupon, apply /
  replace / remove one Coupon on an existing Subscription (Price unchanged),
  cancel, assign/remove an internal Test plan, inspect Product access, clear an existing deprecated `billingExempt` flag, and on a
  card-on catalog toggle `allowCardlessTrial` (UI copy: Disable credit card check).
  Turning `allowCardlessTrial` on starts at most one cardless Trial in this Stripe
  environment. Clearing it keeps Trial; after consume, the Owner is gated to Billing
  Portal until a default payment method exists. Without a payment method on the Customer, create requires a Trial
  or a 100%-off Coupon (Stripe cannot charge a first invoice without one). An
  Admin Trial ends like catalog Trial: Stripe cancels without a card. The page
  shows the catalog environment (Production / Sandbox). The listed Subscription
  is that environment's row only; Customer ids were already split in 0.38.11.
  Coupons are listed from the Stripe account; create them in the Dashboard.
  Removing a Coupon never cancels. `billingExempt` skips the paywall and Seat
  billing for that Organization; new Organizations start false. Kernel does not
  backfill. `BillingProvider` skips `getActiveSubscription` when
  `skipPlanCheck` is true (whole app) or the active Organization is
  `billingExempt`. `allowCardlessTrial` does not skip the paywall.
- `constructEvent`, `processEvent`, `syncStripeData` — webhook verify and re-sync.
  A failed invoice stays `past_due` with access, with or without a payment
  method; AdminActor cancel is the cutoff.
- Trial cancel warning — on `customer.subscription.trial_will_end`, after sync,
  Billing emails a Billing Portal CTA when Stripe would cancel for a missing
  payment method. Requires a reachable selected `trialEnding` template and explicit communication policy in strict mode. Stripe
  fires that event about three days before Trial end. See
  [Billing trial-ending email in 0.34.0](/guides/v0.34.0-billing-trial-ending-email-migration).
