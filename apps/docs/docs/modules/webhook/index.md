---
sidebar_label: Inbound callbacks
---

# Wait for an inbound callback

Give an external service a one-time URL and wait for it to POST a result. The module id is `webhook`. Stripe subscription events have their own route in [Billing](../billing/index.md#http-routes).

## Request a callback

Register `new WebhookModule()` from
`@m5kdev/backend/modules/webhook/webhook.module` and include the webhook
table in the app schema. Configure `WEBHOOK_SECRET` for unnamed callbacks.

```ts
const result = await this.service.webhook.waitForRequest<unknown>(
  async (callbackUrl) => { await provider.startExport({ callbackUrl }); },
  120,
);
if (result.isErr()) return result;
const payload = result.value;
```

Here `provider.startExport` is the app’s external provider call. The module
creates a waiting row and supplies the URL. The result contains the posted
payload or a framework error if delivery fails or times out. Validate the
payload before using it. The default timeout is 60 seconds.

## Authenticate the delivery

Use the URL as supplied, including its token, or use the expected token in
the Authorization bearer header. A row-specific secret takes precedence.
For a named wait, configure the name in the constructor’s second argument.
An unnamed wait uses `WEBHOOK_SECRET`. The chosen credential must exist
when the URL is created.

The default path is `/webhook/{id}` on the app's API origin. For a local
tunnel, set `NGROK_LOCALHOST_TUNNEL`. An unknown row or invalid token gets
HTTP 401. A valid token for an already completed row gets HTTP 409.

## Service reference

| Method | Description |
| --- | --- |
| `waitForRequest<T>(callback, timeoutSec?, opts?)` | Create an Inbound callback, trigger the caller-provided side effect, await the payload as a Result |
| `completed(id, payload)` | Mark a waiting Inbound callback completed with its payload |
| `receive({ id, token, payload })` | HTTP path: verify the exclusive token, then complete |

[Enrich rows with Clay](../clay/index.md) uses this callback flow.
