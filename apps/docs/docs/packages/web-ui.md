# @m5kdev/web-ui

Use this package in a React web app for HeroUI screens, the app sidebar and table controls.

| To render | Start with |
| --- | --- |
| Account, organization and sign-in routes | [Auth routers](../modules/auth/index.md#web-ui) |
| Plan selection and billing settings | [Billing UI](../modules/billing/index.md#frontend-and-ui) |
| A table whose filters survive reloads | [useNuqsTable and NuqsTable](../modules/table/index.md) |
| A member's inbox | [NotificationInbox](../modules/notification/index.md#web-ui) |
| A Support widget or staff desk | [Support components](../modules/support/index.md#react-integration) |

Mount route components in the app router and use global providers from the
[app shell](../modules/app/index.md). For shared data fetching and native
query state, import hooks from [Frontend](./frontend.md).
