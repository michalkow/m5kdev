---
sidebar_label: API reference
---

# App shell API reference

[Connect the browser](./index.md#connect-the-browser) before using hooks.
The app shell resolves one product identity for all descendants.

## Configuration and hooks

| API | Input | Result |
| --- | --- | --- |
| `AppConfigProvider` | `config` with either `{ appName, appUrl, serverUrl }` or `{ experience }`. Both accept `locales` and `roles`. | Provides the resolved configuration to its children. Mixing both forms throws during startup. |
| `useAppConfig()` | Called under the provider. | Returns app name, web URL, server URL and the optional locales, roles and Experience. Throws outside the provider. |
| `useAppRoles(scope?)` | Optional `user`, `organization` or `team`. | Normalized roles for one scope, or all scopes when omitted. |
| `useRoleLabel(scope)` | Role scope. | A function taking a role key and returning its translated label. Falls back to the key. |

Import the provider from `@m5kdev/frontend/modules/app/components/AppConfigProvider`.
The hooks are named exports in `@m5kdev/frontend/modules/app/hooks/<hookName>`.

## Bootstrap

Import both loaders from `@m5kdev/frontend/modules/app/experience`.

- `loadExperience({ url?, signal? })` resolves to the validated public
  descriptor. The default request is `GET /app/experience`.
- `loadExperienceBootstrap({ parseApplication, serialized?, url?, signal?, expectedExperienceId? })`
  resolves to `{ experience, application }`. The app supplies the parser for
  its own configuration. The loader reads embedded JSON first, then uses
  `GET /app/bootstrap` if the document has no embedded value. Pass `null`
  for `serialized` to request the endpoint explicitly.

Both loaders reject unsuccessful requests and invalid descriptors. A mismatched
expected id also rejects bootstrap. [Choose a domain and configure the app](./index.md#experiences)

## Appearance

`createAppearanceScript(options)` returns script text for the document head.
`initializeAppearance(options)` applies the settings directly. Import them
from `@m5kdev/web-ui/appearance`. Set `themeKey` for the brand and `variables`
for its CSS custom properties. Keep the storage key aligned with `ThemeProvider`.
[Apply a theme before first paint](./index.md#appearance-before-first-paint)
