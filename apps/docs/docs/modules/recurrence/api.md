---
sidebar_label: API reference
---

# Recurrence API reference

[Create and edit a schedule](./index.md#create-and-edit-a-schedule) using
the default `recurrence` namespace. Listing requires organization context
and filters by member and organization. The other procedures require a
signed-in actor. Editing or deleting a rule checks access to its parent.

| Procedure | Input | Success value |
| --- | --- | --- |
| `recurrence.create` | `{ name, kind, enabled, recurrenceRules, metadata? }`. Each new rule requires numeric `freq` and `interval`. | `{ recurrence, rules }`. |
| `recurrence.list` | Organization-scoped [list query](../../guides/list-query-and-match-query.md). | `{ rows, total }`. |
| `recurrence.findById` | `{ id }` for a schedule. | Schedule or `null`. |
| `recurrence.update` | Schedule `id` and any changed `name`, `kind`, `enabled` or `metadata`. | Updated schedule. |
| `recurrence.updateRule` | Rule `id`, `freq`, `interval` and the applicable rule fields such as `dtstart`, `until`, `count` or `tzid`. | Updated rule. |
| `recurrence.delete` / `recurrence.deleteRule` | `{ id }` for the schedule or rule respectively. | `{ id }`. |

## Rule fields

| Fields | Values |
| --- | --- |
| `freq`, `interval` | Required numbers for both creation and rule edits. Use the frequency codes of your app's evaluator. |
| `dtstart`, `until`, `count` | Start Date, inclusive end Date and occurrence count. |
| `tzid`, `wkst` | Time zone string and numeric week start. |
| `bymonth`, `bymonthday`, `byweekday`, `byyearday`, `byweekno`, `bysetpos` | A number or array of numbers selecting calendar positions. |
| `byhour`, `byminute`, `bysecond` | A number or array of numbers selecting times. |

`findById` reads the schedule alone. Keep the `rules` returned from creation
if the editor needs to update one later. Deleting a schedule cascades to its rules.
