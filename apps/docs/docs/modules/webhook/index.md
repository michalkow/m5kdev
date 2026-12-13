---
sidebar_label: Inbound callbacks
---

# Wait for an inbound callback

Use an inbound callback when you start a particular operation and need its
result. For example, an export provider can accept a request immediately,
then POST the completed export id to a URL you supply. Each wait creates its
own database row and URL. Stripe subscription events use [Billing’s Stripe webhook](../billing/api.md#http-routes).

## Register the receiver

Register `new WebhookModule()` from
`@m5kdev/backend/modules/webhook/webhook.module`, include the `webhook`
table in the app schema, and apply the app migration. Set `WEBHOOK_SECRET`
on the server. Configure `app.urls.api` to an origin the provider can reach.
For local development, `NGROK_LOCALHOST_TUNNEL` overrides that origin.

## Request a callback

In the service that owns exports, use the injected Webhook service and the
provider's start endpoint. This example assumes the provider accepts JSON with
a `callbackUrl` field and later delivers `{ "exportId": "exp_42" }`.
Adapt those two fields to your provider's contract.

```ts
import { z } from "zod";

const exported = z.object({ exportId: z.string().min(1) });
const delivery = await this.service.webhook.waitForRequest<unknown>(async (callbackUrl) => {
  const started = await fetch(providerStartUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ callbackUrl }),
  });
  if (!started.ok) throw new Error(`Export start returned ${started.status}`);
}, 120);

if (delivery.isErr()) return delivery;
const parsed = exported.safeParse(delivery.value);
if (!parsed.success) return this.error("BAD_GATEWAY", "Export provider omitted the export id");
const exportId = parsed.data.exportId;
```

The start call should return as soon as the provider accepts the work. The
120-second deadline starts when the waiting row is created and includes time
spent in the start call. The service checks the row after that call returns,
then about once a second until it sees a delivery or times out. For a wait
that should outlive a browser request, run it in a [Workflow job](../workflow/index.md).

## Authenticate the delivery

During local testing, use the issued URL as the value of `CALLBACK_URL` while
the wait is active. This sends the same request the example provider would send.

```sh
curl -i -X POST "$CALLBACK_URL" \
  -H 'Content-Type: application/json' \
  -d '{"exportId":"exp_42"}'
```

Expect HTTP 200 and `{"message":"Webhook completed"}`. The waiting service
receives the posted JSON, so the example reads `exp_42`. Repeating the request
after completion returns 409. Treat the URL as a credential.

<span id="service-reference" />

See the [Inbound callback API reference](./api.md) for named credentials,
service signatures, delivery responses and timeout errors.
