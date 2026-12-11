---
sidebar_label: Recurrence
---

# Recurring schedules

Store what repeats and the rules that describe when it repeats. Use a Workflow job to act on a due occurrence.

## Register Recurrence

Add `new RecurrenceModule()` from
`@m5kdev/backend/modules/recurrence/recurrence.module` to the module array of
an app with Auth. Include the Recurrence tables in the app schema and migrate.
The default tRPC namespace is `recurrence`. Pass `namespace` or `grants` to the
constructor to customize the name or permissions.

## Create and edit a schedule

This example uses a signed-in tRPC client. The app supplies `weeklyFrequency`,
the numeric frequency used by its schedule evaluator, and `firstRun`, a Date.
Create the schedule and its rules in one request.

```ts
const { recurrence, rules } = await client.recurrence.create.mutate({
  name: "Weekly report",
  kind: "report",
  enabled: true,
  recurrenceRules: [{ freq: weeklyFrequency, interval: 1, dtstart: firstRun }],
});
```

The schedule and rules are written together in a transaction. Keep both
ids. To switch to every other week, update the returned rule. To pause
all occurrences, update the schedule itself.

```ts
const [rule] = rules;
if (rule) {
  await client.recurrence.updateRule.mutate({ id: rule.id, freq: rule.freq, interval: 2 });
}
await client.recurrence.update.mutate({ id: recurrence.id, enabled: false });
```

## Run the scheduled action {#procedure-reference}

Recurrence stores the definition. Your [Workflow job](../workflow/jobs.md)
evaluates due rules, checks that the schedule is enabled and performs the
action. Use the schedule id and occurrence time to identify a delivery when
a worker retries. [Recurrence API reference](./api.md)
