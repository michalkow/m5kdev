---
title: AI usage and allowances API
---

Use the signed-in application's tRPC client to read token use, provider-reported spending in USD, and monthly limits. The client must send your active session cookie. For an Organization report, first select that Organization in your session.

| Procedure | Who can use it | Inputs |
| --- | --- | --- |
| `ai.myUsage.query` | Signed-in User | Optional `{ month }`. Includes all of your work across Organizations. |
| `ai.organizationUsage.query` | Owner of the active Organization, or its signed-in platform administrator | Optional `{ month }`. Includes Organization-only work. |
| `ai.usage.query` | Platform administrator | `{ subject, month? }`. Use `{ kind: "user", id }`, `{ kind: "organization", id }`, or `{ kind: "platform" }`. |
| `ai.setAllowance.mutate` | Platform administrator | `{ subject, limit }` for a User or Organization. A nonnegative number sets the monthly USD limit, `null` sets unlimited, and `"inherit"` restores the application default. |

Omit `month` for the current UTC calendar month. To select a past month, pass a date in that month, for example `"2026-03-01"`.

```ts
const report = await client.ai.myUsage.query({ month: "2026-03-01" });
console.log(report.cost, report.totalTokens, report.missingCost);

await client.ai.setAllowance.mutate({
  subject: { kind: "organization", id: organizationId },
  limit: 25,
});
```

`cost` sums reported prices. `missingCost` counts attempts without a price. `attempts` includes those attempts, and available tokens still count. A single call for a User in an Organization appears in both reports. Adding those two totals would count that charge twice.

`limit`, `source`, `enforced` and `reached` describe the applicable allowance. In Starter, enforcement is opt-in. If `enforced` is false, reports still show usage and saved overrides. A new AI request can return `TOO_MANY_REQUESTS` once an enforced limit is reached. Work already admitted and Memory maintenance can continue. Ask an administrator to adjust your limit, or wait until the next UTC calendar month.

Sign in again after `UNAUTHORIZED`. For `FORBIDDEN`, check the selected Organization and your role. For `BAD_REQUEST`, check the date, subject and limit.
