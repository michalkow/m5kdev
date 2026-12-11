# @m5kdev/email

Build the contents of a product email in your app’s email workspace. Use the shared layout and buttons to carry the product brand across templates.

```tsx
import { CtaButton } from "@m5kdev/email/components/CtaButton";

export function InvitationLink({ url }: { url: string }) {
  return <CtaButton href={url}>Accept invitation</CtaButton>;
}
```

Use `EmailLayout` from `@m5kdev/email/components/EmailLayout` around the message
body. It accepts the template's brand and preview text and renders the header
and footer. Import shared template prop types from `@m5kdev/email/types`.

Register the finished template with the backend [Email module](../modules/email/index.md)
to render a local preview or deliver it through Resend.
