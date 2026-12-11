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

## Accept the enriched row

In Clay, use the incoming `callback` field as the final HTTP POST destination.
For example, configure that step to send `{ "company": "Example" }` as JSON.
Check the returned shape before updating your company record.

```ts
import { z } from "zod";

const company = z.object({ company: z.string().min(1) }).safeParse(enrichmentData);
if (!company.success) return this.error("BAD_GATEWAY", "Clay omitted the company name");
const displayName = company.data.company;
```

If the wait times out, check that Clay received the complete callback URL
and sent its response within the table's timeout.

<span id="service-reference" />

[Clay API reference](./api.md)
