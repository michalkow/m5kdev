---
sidebar_label: Email
---

# Send a transactional email

Register your app’s React Email templates once. Auth, Billing and your own services can then render messages with the recipient’s locale and the product’s branding.

## Register templates and choose a delivery mode {#registration}

```ts
import { EmailModule } from "@m5kdev/backend/modules/email/email.module";

const email = new EmailModule(templates);
```

Add the instance to the backend module array. Supply the sender and delivery
mode in `config.email`, and the Resend client configuration in `config.resend`
when sending. Include templates for `verification`, `passwordReset`,
`accountDeletion` and `organizationInvite`.

| Mode | What happens when you send |
| --- | --- |
| `store` | Writes the rendered message to the configured output directory. Read it with `listStoredEmails` or `readStoredEmail`. |
| `log` | Logs the message. |
| `send` | Delivers through Resend. |

## Send from a service {#sending}

Once the app has registered a `reportReady` template, its reporting service
can send a link using the resolved Experience and the recipient's locale:

```ts
await services.email.sendBrandTemplate(
  recipient.email,
  "reportReady",
  { reportTitle: report.title },
  {
    experience, // resolved request descriptor or a configured Experience id
    linkPaths: { url: `/reports/${report.id}`, settingsUrl: "/settings" },
    locale: recipient.locale,
  },
);
```

Use `sendTemplate` or `sendBrandTemplate` for app messages. Auth supplies
purpose-specific methods such as `sendVerification`, `sendResetPassword` and
`sendOrganizationInvite`. Register the corresponding optional templates when
using Waitlist, trial reminders or a Notification email channel.

## Preview locally {#email-preview-helper}

Add `new EmailPreviewModule({ mountPath: "/__emails" })` alongside Email.
Import it from `@m5kdev/backend/modules/email/email.preview.module`.
With `APP_ENV=local` and delivery mode `store`, the route displays the stored
messages without authentication. All deployed environments skip this route.

## Build a template {#app-template-pattern}

App email packages compose content inside shared layout components:

```tsx
import { Heading, Text } from "@react-email/components";
import { CtaButton } from "@m5kdev/email/components/CtaButton";
import { EmailLayout } from "@m5kdev/email/components/EmailLayout";

export function VerificationEmail({ previewText, brand, url, t, htmlLang }) {
  return (
    <EmailLayout previewText={previewText} brand={brand} htmlLang={htmlLang}>
      <Heading>{t("verification.title")}</Heading>
      <Text>{t("verification.body")}</Text>
      <CtaButton href={url}>{t("verification.action")}</CtaButton>
    </EmailLayout>
  );
}
```

Register templates with `EmailModule` and translation keys for `subject` /
`previewText`. Subjects and bodies follow the recipient's locale (pass
`OverrideOptions.locale`; EmailModule does not load User or Organization) —
see [User and organization locale migration](/guides/user-org-locale-migration).

## Select templates and sender by Experience {#immediate-sends-for-an-experience}

Pass the resolved Experience to a send from a browser request so branding and links belong to the product that initiated it. [Configure senders and template sets](./experiences.md#immediate-sends-for-an-experience)

## Choose a brand for scheduled mail {#scheduled-admin-and-webhook-communication}

Carry a validated Experience id into queued work, or configure a policy that selects from trusted event and resource ids. [Configure background mail](./experiences.md#scheduled-admin-and-webhook-communication)

## Check for optional templates {#optional-template-availability}

Check whether a template is reachable before offering an optional notification. [Check a template set](./experiences.md#optional-template-availability)

## Verify a stored message {#email-service-reference}

With delivery mode set to `store`, send the example above to a local test
recipient. Look up the latest message for that address and check the rendered
destination before enabling delivery.

```ts
const message = await services.email.findLatestStoredEmail({ to: recipient.email });
if (!message) throw new Error("No stored report email for this recipient");
const subject = message.subject;
const html = message.html;
```

[Email API reference](./api.md)
