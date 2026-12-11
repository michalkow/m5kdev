---
sidebar_label: Clay
---

# Send a row to Clay

Send a row to a configured Clay table and receive its enrichment result through a one-time callback.

## Configure the table

Pin `@m5kdev/module-clay` to the framework release. Register the table and
[Inbound callback](../webhook/index.md) in the app's module array. Set
`WEBHOOK_SECRET` and use a callback origin reachable by Clay.

```ts
import { ClayModule } from "@m5kdev/module-clay";
import { WebhookModule } from "@m5kdev/backend/modules/webhook/webhook.module";

const enrichment = new ClayModule({
  tables: {
    companies: { webhookUrl: clayWebhookUrl, timeoutInSeconds: 120 },
  },
});
const callbacks = new WebhookModule();
```

## Wait for the result

```ts
const response = await this.service.clay.sendToTable("companies", {
  domain: "example.com",
});
if (response.isErr()) return response;
const enrichmentData = response.value;
```

Configure the Clay automation to POST its result to the supplied callback URL.
The table's timeout takes precedence over the call's optional timeout.
`waitForResponse<T>(webhookUrl, row, timeoutInSeconds?)` accepts a destination
directly. Validate the returned payload in the consuming service before using
its fields. An unconfigured table returns `NOT_FOUND`.

## Service reference

| Call | Destination | What comes back |
| --- | --- | --- |
| `sendToTable(table, row, timeoutInSeconds?)` | Named table from the module configuration. The configured table timeout takes precedence. | Result containing the callback body. An unknown table returns `NOT_FOUND`. |
| `waitForResponse<T>(webhookUrl, row, timeoutInSeconds?)` | Explicit Clay webhook URL. Defaults to a 60-second wait when no timeout is supplied. | Result containing the callback body typed as `T`. Validate it at the consuming boundary. |

Clay receives the row as JSON with the issued URL in the **`callback`** field.
Configure the final step in your Clay table to POST JSON to that field.
Set `CLAY_WEBHOOK_AUTH_TOKEN` to send the optional `x-clay-webhook-auth`
header on the outbound request. [Delivery responses and timeouts](../webhook/api.md#delivery-responses)
