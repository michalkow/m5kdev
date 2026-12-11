---
sidebar_label: Connections
---

# Link a third-party account

Connect Google Drive or LinkedIn so your app can call the provider for a signed-in user. The user signs into your app through Auth first. The linked provider account is stored separately.

## Link Google Drive

Register the providers you plan to use in the app's module array:

```ts
import { createBackendApp } from "@m5kdev/backend/app";
import { ConnectModule } from "@m5kdev/backend/modules/connect/connect.module";
import { createGoogleProvider } from "@m5kdev/backend/modules/connect/connect.google";
import { createLinkedInProvider } from "@m5kdev/backend/modules/connect/connect.linkedin";

createBackendApp(config, [
  new ConnectModule([createLinkedInProvider(), createGoogleProvider()]),
]);
```

1. Configure the OAuth client as described [below](#google-drive-read-only).
2. On the authenticated API origin, open
   `/connect/google/start?redirect=%2Fsettings`. The browser visits Google
   for consent and returns through `/connect/google/callback`.
3. On success, the local settings page receives `connect_success=true` and
   `provider=google`. Read `connect.list` to display the linked account.
   Its response excludes credentials.

## Google Drive configuration {#google-drive-read-only}

The Google provider requests Drive read access and stores refreshable OAuth tokens for long-lived API use.

### Environment variables

| Variable               | Purpose                                                                                                          |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `GOOGLE_CLIENT_ID`     | OAuth client ID from Google Cloud Console                                                                        |
| `GOOGLE_CLIENT_SECRET` | OAuth client secret                                                                                              |
| App API origin         | Canonical API origin from `createBackendApp` app configuration; legacy environment defaults are normalized there |

Redirect URI registered in Google Cloud Console:

```
{canonical-api-origin}/connect/google/callback
```

### Google Cloud Console setup

1. Create or select a Google Cloud project.
2. Enable the **Google Drive API**.
3. Configure the OAuth consent screen (add `.../auth/drive.readonly` scope if prompted).
4. Create an OAuth 2.0 client (type: **Web application**).
5. Add the authorized redirect URI above.
6. Copy the client ID and secret into your app environment.

### Scopes

- `openid`, `email`, `profile` — user identity for the linked account
- `https://www.googleapis.com/auth/drive.readonly` — read-only Drive access

The provider sends `access_type=offline` and `prompt=consent` so the first successful link stores a refresh token.

## LinkedIn configuration {#linkedin}

Requires `LINKEDIN_CLIENT_ID` and `LINKEDIN_CLIENT_SECRET`. Register the callback derived from app configuration:

```
{canonical-api-origin}/connect/linkedin/callback
```

## Use more than one app domain {#domains-callbacks-and-return-destinations}

`ConnectModule` derives each provider callback from the selected Experience's
canonical API origin and the module's `mountPath` (default `/connect`). With
`mountPath: "/connections"`, Google uses
`https://your-api.example/connections/google/callback`. Register every derived
canonical callback with the provider before enabling those Experiences. Provider
factories no longer read `VITE_SERVER_URL`; existing app name/URL/environment
configuration remains the supported single-Experience shorthand.

For unrelated product domains, prefer a same-origin API/auth proxy on each domain.
The User must be authenticated on the **same canonical API authority** used by its
provider callback. In strict Experience mode, starting on a web-only domain or an
alias is rejected: a host-only session on that host would not reach the canonical
callback. Enter and sign in through the canonical website/API before linking.
Aliases still resolve public Experience configuration; they do not provide SSO or
transfer cookies. Do not route product B through product A's cookies.

A shared API can select an Experience from its registered browser Origin when
starting. Top-level navigation to a distinct shared API usually sends no Origin;
an ambiguous start is rejected rather than choosing a default brand. For a shared-API
browser, use the private JSON start instead of a top-level GET:

```ts
const response = await fetch(`${experience.apiOrigin}/connect/google/start`, {
  method: "POST",
  credentials: "include",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ redirect: "/settings" }),
});
if (!response.ok)
  throw new Error("Unable to start connection. Try again here.");
const { url } = await response.json();
window.location.assign(url);
```

The browser supplies its actual Origin on POST. The body accepts only optional
`redirect`; provider comes from the route. State/callback/provider overrides are
rejected. Success is `{ url }` with `Cache-Control: private, no-store`. The example
uses the default `/connect` mount; use your configured `mountPath`. Cookies must
work for that registered web/API pair; this operation does not add SSO.

Use the
domain-local proxy, or a trusted server integration with explicit validated context.
Callbacks may omit Origin: private state supplies the Experience, which is checked
against the API/Origin relationship configured for that host. A conflicting actual
Origin or another Experience's callback cannot replace it.

Custom providers can keep an explicit registered `redirectUri`. In strict mode its
origin and path must match that Experience's canonical API callback route; a fixed
registered query is retained exactly through authorization and token exchange.
For explicit per-Experience values, use `redirectUris`:

```ts
createGoogleProvider({
  clientId: process.env.GOOGLE_CLIENT_ID,
  clientSecret: process.env.GOOGLE_CLIENT_SECRET,
  redirectUris: {
    productA: "https://a.example/connect/google/callback",
    productB: "https://b.example/connect/google/callback",
  },
});
```

Omitting callback overrides derives them from app configuration. Explicit client
credentials can also be passed to either factory; the existing environment
credential convenience remains. Callback topology is validated at boot. OAuth
`authorizationExtraParams` cannot replace state, redirect URI, client id, response
type, scopes, PKCE or nonce parameters; configure scopes in `scopes`.

The start `redirect` can be a local path or an absolute URL within the selected
canonical web origin. External, protocol-relative (including same-host forms),
malformed and repeated values are rejected. The local destination is stored with
the original User, session, provider, callback URI, PKCE and expiry. Callback query
`redirect`/Experience values cannot relabel that flow. Success adds
`connect_success=true&provider=<provider>` to the stored destination. A provider
cancellation or exchange/profile failure adds `error=CONNECTION_FAILED&provider=...`
there, without displaying technical provider details. Missing/invalid/expired or
replayed state produces a safe400 response without an unbound redirect. Callback
still requires the original authenticated User/session; this module does not
recover identity from a website name.

## Reconnect or unlink an account {#state-lifetime-and-service-consumers}

OAuth state lives in private per-app memory for ten minutes. Keep start and
callback on the same instance. A restart, expired state or cancellation requires
a new linking flow. Reconnecting updates the existing account row. Unlinking
removes the local Connection. Provider-side revocation is a separate action.

Direct service callers pass authenticated `ConnectFlowContext` to
`startAuth(input, context)` and `handleCallback(input, context)`. The completion
result supplies the canonical navigation destination. Server-side consumers can
refresh a stored connection using `refreshToken(connectionId)`.

## List and remove connections {#trpc-procedures}

| Procedure        | Auth                    | Description                                            |
| ---------------- | ----------------------- | ------------------------------------------------------ |
| `connect.list`   | Required                | Pass `{}` or filter by `providers: string[]` or `inactive: true` (revoked only). Returns an array of connections with both tokens omitted. |
| `connect.delete` | Required + delete grant | Pass `{ id }` to remove a connection. Returns `{ id }`.                              |

OAuth start/callback routes are Express-only (`/connect/:provider/start`, `/connect/:provider/callback`).
