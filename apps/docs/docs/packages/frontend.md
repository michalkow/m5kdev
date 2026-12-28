# @m5kdev/frontend

Use shared hooks and providers to connect React and Expo screens to the same backend.

```tsx
import { useAppConfig } from "@m5kdev/frontend/modules/app/hooks/useAppConfig";

export function ProductName() {
  const { appName } = useAppConfig();
  return <span>{appName}</span>;
}
```

`useAppConfig()` reads the value supplied by `AppConfigProvider`. Mount the
[app providers](../modules/app/index.md) before calling a feature hook.
`AuthProvider` supplies the session and `AppTrpcQueryProvider` connects typed
queries to the API.

To use the signed-in User’s language for translations, initialize i18next
before mounting `AuthProvider`. The provider applies the session locale to
that instance. Apps without i18next initialization, including Starter Expo,
can use the session without changing the app language.

| Task | API |
| --- | --- |
| Upload a browser file or native asset | [useS3Upload](../modules/file/frontend.md) |
| Manage pagination on native or web | [useTableQueryParams](../modules/table/index.md) |
| Refresh queries after background work | [ServerEventProvider](../modules/server-events/index.md) |
| Stream an agent reply | [useAiStream](../modules/ai/index.md#streams-and-conversation) |

Browser-specific routes, components and URL state live in [Web UI](./web-ui.md).
