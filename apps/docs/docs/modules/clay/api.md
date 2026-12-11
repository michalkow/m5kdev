---
sidebar_label: API reference
---

# Clay API reference

Register `new ClayModule({ tables })` alongside Webhook. Each table key
maps to a required `webhookUrl` and optional `timeoutInSeconds`. Calls use
the injected `clay` service. [Send and validate a row](./index.md#wait-for-the-result)

| Call | Destination | What comes back |
| --- | --- | --- |
| `sendToTable(table, row, timeoutInSeconds?)` | Named table from the module configuration. The configured table timeout takes precedence. | Result containing the callback body. An unknown table returns `NOT_FOUND`. |
| `waitForResponse<T>(webhookUrl, row, timeoutInSeconds?)` | Explicit Clay webhook URL. Defaults to a 60-second wait when no timeout is supplied. | Result containing the callback body typed as `T`. Validate it at the consuming boundary. |

Clay receives the row as JSON with the issued URL in the **`callback`** field.
Configure the final step in your Clay table to POST JSON to that field.
Set `CLAY_WEBHOOK_AUTH_TOKEN` to send the optional `x-clay-webhook-auth`
header on the outbound request. [Delivery responses and timeouts](../webhook/api.md#delivery-responses)
