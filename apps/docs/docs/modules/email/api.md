---
sidebar_label: API reference
---

# Email API reference

Use the injected `email` service. See [Send from a service](./index.md#sending)
for a branded template with a localized report link.

## Templates and delivery

| Method | Input | Success value |
| --- | --- | --- |
| `sendTemplate(to, key, props, options?)` | One recipient or an array, a registered template key, and its props. Options can include locale, Experience and link paths. | A Result with no value after the configured delivery action. |
| `sendBrandTemplate(to, key, props, options?)` | Same arguments, with the configured brand supplied to the template. | Same delivery Result. |
| `hasTemplate(input)` | `{ scope: "any", templateKey }` or `{ scope: "experience", experienceId, templateKey }`. | Synchronous Result containing a boolean. |
| `resolveCommunicationExperience(input?)` | An explicit Experience id in the input or trusted communication context for the app policy. | Result containing the public Experience descriptor. |
| `listStoredEmails()` / `readStoredEmail(id)` | Local stored message inventory or a stored id. | Promise of summaries, or one full message including HTML (null if missing). |
| `findLatestStoredEmail({ to?, templateId? })` | Optional recipient and template filters. | Promise of the latest matching message or null. |

## Send options

`options.locale` selects the translation language. `options.experience` selects
the public descriptor or its configured id. `linkPaths` maps template prop names
to local destinations. The service resolves them against the Experience's web
origin. The subject, preview text and sender can be overridden with `subject`,
`previewText` and `from`.

A missing template returns `INTERNAL_SERVER_ERROR`. Check the template key and
the Experience's template set. In `send` mode, verify the Resend client and
sender address. In `store` mode, `clearStoredEmails()` removes all stored
messages in the configured directory and resolves without a value.
