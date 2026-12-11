# Customize Stripe Checkout and Portal sessions

Start with the default [Billing setup](./index.md). Add server-side session
options when a product needs its own tax collection, display name, links or
Portal configuration. The organization owner starts both browser flows.

## Customize Checkout {#contextual-checkout-presentation-and-returns}

Set `checkoutSessionCreate` for options shared by every session. For instance,
enable tax id collection for all customers. To choose a display name for the
current product, add `resolveCheckoutSessionCreate`:

```ts
new BillingModule({
  stripe,
  checkoutSessionCreate: { tax_id_collection: { enabled: true } },
  resolveCheckoutSessionCreate: async ({ experience, organization, checkout }) => ({
    branding_settings: { display_name: experience.brand.name },
    metadata: { experience: experience.id, billingLocale: organization.locale ?? "en" },
    // checkout contains the effective priceId, quantity, trialDays and card policy.
  }),
}, resolved);
```

The callback receives the approved Experience, Stripe environment, organization,
authoritative Customer id, authenticated source and effective checkout details.
The browser supplies a catalog `priceId` and an optional local `returnPath`.
Keep Stripe parameters on the server.

| Order | How Billing applies the options |
| --- | --- |
| 1. Framework defaults | Set the customer, items, trial policy and return URLs for this purchase. |
| 2. Static options | Merge the fields from the module constructor. |
| 3. Contextual callback | Merge the fields returned for this session. A callback failure stops session creation. |

Objects merge recursively. Arrays replace previous arrays, `null` assigns a
value and `undefined` skips it. If you replace a return URL, your app owns
the continuation. Overriding the customer or correlation metadata can cause
the default return check to reject the session.

## Start the right browser flow

| API layout | Checkout | Portal |
| --- | --- | --- |
| API or proxy on the canonical product domain | Open `GET /stripe/checkout/:priceId` | Open `GET /stripe/portal` |
| Separate shared API | Call `billing.startCheckout` with `{ priceId, returnPath? }` | Call `billing.startPortal` with `{ returnPath? }` |

For a shared API, send an authenticated request from a configured browser
origin and navigate to the returned `url`. For a domain-local API, start on
the canonical authenticated host so the session cookie reaches the callback.
The default return path is `/billing`.

### Verify a Checkout return

The default success URL includes Stripe's literal `{CHECKOUT_SESSION_ID}`.
Billing retrieves the completed Session and verifies its correlation nonce,
customer and live/test environment before syncing the original organization.
A cancel return validates its context and navigates. Signed webhooks also
reconcile when the browser never returns.

Use a stable `experienceFlowSecret` or a `BETTER_AUTH_SECRET` of at least
32 characters for signed continuations. A custom return path requires signing.
It must be local. The proof lasts 24 hours and remains bound to the original
user, session, organization and owner membership. If a link expires or the
user switches context, return to the original website, select the organization
and start from Billing again. Legacy single-Experience apps can still use their
unsigned default destination. Strict registries require a signed return.

## Customize the Portal {#contextual-portal-and-trial-ending-mail}

Choose a Portal configuration and locale for the Experience:

```ts
new BillingModule({
  stripe,
  billingPortalSessionCreate: { locale: "auto" },
  resolveBillingPortalSessionCreate: ({ experience, organization, source }) => ({
    configuration: portalConfigurations[experience.id],
    locale: organization.locale === "pl" ? "pl" : "auto",
    // source.kind is browser or trial-ending; only browser has User/session/Member.
  }),
}, resolved);
```

The same merge order applies to Portal options. `/stripe/portal/return` checks
the signed context, current live owner and environment-specific customer before
syncing. Repeat returns can reconcile again. Stripe has no Portal Session
retrieval API, so this check establishes the app resource and current authority.
A custom `return_url` gives the app responsibility for navigation. Checkout
session branding, Portal configuration and account-wide invoice or receipt
branding are separate Stripe settings.

### Send a trial reminder

When Stripe sends `customer.subscription.trial_will_end`, Billing reconciles
the subscription and checks whether the missing payment method would end the
trial. To choose the brand and create a Portal link without a browser session,
register an [Email communication policy](../email/experiences.md):

```ts
import { experienceIdSchema } from "@m5kdev/commons/modules/app/experience.schema";
import type { CommunicationPolicy } from "@m5kdev/backend/modules/email/email.schema";

// App-owned routing from trusted resources, not recipient email or a previous visit.
const subscriptionExperiences = new Map([
  ["sub_product_a", experienceIdSchema.parse("product-a")],
  ["sub_product_b", experienceIdSchema.parse("product-b")],
]);
const communicationPolicy: CommunicationPolicy = ({ event, resourceId }) =>
  event === "billing.trial-will-end" && resourceId
    ? subscriptionExperiences.get(resourceId)
    : undefined;
new EmailModule(templates, { templateSets, communicationPolicy });
```

The policy receives the event id, organization id and subscription id as the
resource. Billing resolves the Experience once for both the Portal and the
message. A selected template set without `trialEnding` skips the reminder.
A missing or invalid required policy fails before creating the Portal session.

The customer email receives the message in the organization's locale. On return,
a current owner must sign in and have that organization active. Successful
sends suppress sequential duplicates within the process. Failed sends can retry.
Distributed or concurrent exactly-once delivery needs app-level handling.

### Custom service composition

If you construct `BillingService` directly, pass the registry, flow signer and
contextual callbacks in its fourth constructor argument. Supply actual browser
user, session and validated request context to `startCheckout`, `completeCheckout`,
`startPortal` and `completePortal`. Provide approved `checkoutUrls` and
`portalReturnUrl` when constructing the repository. [Service operations](./api.md#service)
