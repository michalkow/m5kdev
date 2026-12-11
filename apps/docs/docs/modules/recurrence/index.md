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

Send `name`, `kind`, `enabled`, `metadata` and `recurrenceRules` to
`recurrence.create`. The result contains `{ recurrence, rules }`. Keep the
schedule id when editing its name or enabled state, and a rule id when changing
one occurrence pattern.

## Procedure reference

| Procedure | Input | Success value |
| --- | --- | --- |
| `recurrence.create` | `{ name, kind, enabled, recurrenceRules, metadata? }`. Each new rule requires numeric `freq` and `interval`. | `{ recurrence, rules }`. |
| `recurrence.list` | Organization-scoped [list query](../../guides/list-query-and-match-query.md). | `{ rows, total }`. |
| `recurrence.findById` | `{ id }` for a schedule. | Schedule or `null`. |
| `recurrence.update` | Schedule `id` and any changed `name`, `kind`, `enabled` or `metadata`. | Updated schedule. |
| `recurrence.updateRule` | Rule `id`, `freq`, `interval` and the applicable rule fields such as `dtstart`, `until`, `count` or `tzid`. | Updated rule. |
| `recurrence.delete` / `recurrence.deleteRule` | `{ id }` for the schedule or rule respectively. | `{ id }`. |

The module stores schedules and rules. Your [Workflow](../workflow/index.md)
owns execution, such as sending a reminder when the schedule is due.
