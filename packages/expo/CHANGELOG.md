# @m5kdev/expo

## 0.51.8

### Patch Changes

- @m5kdev/frontend@0.51.8
- @m5kdev/commons@0.51.8

## 0.51.7

### Patch Changes

- @m5kdev/frontend@0.51.7
- @m5kdev/commons@0.51.7

## 0.51.6

### Patch Changes

- d3af5b6: Permission checks now share one decision path for single records, filtered collections and paginated results.
  Waitlist signup verifies the proof against the validated invitation and respects custom repository denials.
  Apps such as Starter Expo can refresh sessions without initializing i18next or triggering a translation error.
  Clay now reports a failed outbound delivery immediately and preserves the upstream cause instead of waiting for a callback timeout.
  Generated Playwright tests check the MCP tools available for the selected modules.
  Shared client controls, schema helpers, email templates and media adapters reuse common implementations.
  The reference app reuses its validated startup configuration without requesting it a second time.
- Updated dependencies [d3af5b6]
- Updated dependencies [d3af5b6]
  - @m5kdev/commons@0.51.6
  - @m5kdev/frontend@0.51.6

## 0.51.5

### Patch Changes

- @m5kdev/frontend@0.51.5
- @m5kdev/commons@0.51.5

## 0.51.4

### Patch Changes

- Updated dependencies [142a463]
  - @m5kdev/commons@0.51.4
  - @m5kdev/frontend@0.51.4

## 0.51.3

### Patch Changes

- @m5kdev/commons@0.51.3
- @m5kdev/frontend@0.51.3

## 0.51.2

### Patch Changes

- @m5kdev/frontend@0.51.2
- @m5kdev/commons@0.51.2

## 0.51.1

### Patch Changes

- @m5kdev/frontend@0.51.1
- @m5kdev/commons@0.51.1

## 0.51.0

### Patch Changes

- @m5kdev/frontend@0.51.0
- @m5kdev/commons@0.51.0

## 0.50.1

### Patch Changes

- 594367e: Confirm explicit requests for human support with one persistent, localized system message, including concurrent retries.

  Disable the mobile human-request action once the Case has human handling, retaining accepted state if refreshing its transcript fails.
  - @m5kdev/frontend@0.50.1
  - @m5kdev/commons@0.50.1

## 0.50.0

### Patch Changes

- Updated dependencies [72631fd]
- Updated dependencies [9c0bde7]
  - @m5kdev/commons@0.50.0
  - @m5kdev/frontend@0.50.0

## 0.49.0

### Minor Changes

- c5e5fd3: Add product-bound guest Support with private device-local tokens, shared customer operations and unverified contact details in the existing desk. Case types now distinguish User and guest ownership with nullable userId; applications must generate the additive requester migration before running the updated backend.

  Provide a reusable Expo guest Support chat with private caller-owned storage, safe retries, active-only recovery, files, citations, handoff and feedback. File-only replies now publish without translating empty text.

  Coordinate Guest session persistence across client instances, bound request and upload waits, recover interrupted case/feedback loads, and renew rejected upload authorizations while retaining exact submitted commands. Keep attachment-only publication previews private by rejecting previews without text. Preserve guest product metadata separately from documentation Experiences and retain viewing renditions in the standalone client contract.

  Ship the React Table dependency referenced by public Frontend declarations so isolated consumers retain typed table callbacks.

### Patch Changes

- Updated dependencies [c5e5fd3]
  - @m5kdev/commons@0.49.0
  - @m5kdev/frontend@0.49.0

## 0.48.1

### Patch Changes

- @m5kdev/frontend@0.48.1
- @m5kdev/commons@0.48.1

## 0.48.0

### Patch Changes

- Updated dependencies [456f98d]
  - @m5kdev/commons@0.48.0
  - @m5kdev/frontend@0.48.0

## 0.47.1

### Patch Changes

- Updated dependencies [0515ea7]
- Updated dependencies [cb898f1]
  - @m5kdev/commons@0.47.1
  - @m5kdev/frontend@0.47.1

## 0.47.0

### Patch Changes

- Updated dependencies [a54c045]
  - @m5kdev/commons@0.47.0
  - @m5kdev/frontend@0.47.0

## 0.46.2

### Patch Changes

- @m5kdev/commons@0.46.2
- @m5kdev/frontend@0.46.2

## 0.46.1

### Patch Changes

- Updated dependencies [c2298de]
  - @m5kdev/commons@0.46.1
  - @m5kdev/frontend@0.46.1

## 0.46.0

### Patch Changes

- Updated dependencies [caba6f7]
- Updated dependencies [caba6f7]
  - @m5kdev/commons@0.46.0
  - @m5kdev/frontend@0.46.0

## 0.45.6

### Patch Changes

- @m5kdev/commons@0.45.6
  - @m5kdev/frontend@0.45.6

## 0.45.5

### Patch Changes

- @m5kdev/frontend@0.45.5
  - @m5kdev/commons@0.45.5

## 0.45.4

### Patch Changes

- Updated dependencies [02bf5d5]
  - @m5kdev/frontend@0.45.4
  - @m5kdev/commons@0.45.4

## 0.45.3

### Patch Changes

- Updated dependencies [72ccbab]
- Updated dependencies [3b57354]
  - @m5kdev/commons@0.45.3
  - @m5kdev/frontend@0.45.3

## 0.45.2

### Patch Changes

- Updated dependencies [7dfbaab]
  - @m5kdev/frontend@0.45.2
  - @m5kdev/commons@0.45.2

## 0.45.1

### Patch Changes

- @m5kdev/frontend@0.45.1
  - @m5kdev/commons@0.45.1

## 0.45.0

### Patch Changes

- Updated dependencies [b3b7cb8]
  - @m5kdev/frontend@0.45.0
  - @m5kdev/commons@0.45.0

## 0.44.0

### Patch Changes

- @m5kdev/frontend@0.44.0
  - @m5kdev/commons@0.44.0

## 0.43.1

### Patch Changes

- @m5kdev/frontend@0.43.1
  - @m5kdev/commons@0.43.1

## 0.43.0

### Patch Changes

- @m5kdev/frontend@0.43.0
  - @m5kdev/commons@0.43.0

## 0.42.0

### Patch Changes

- @m5kdev/frontend@0.42.0
  - @m5kdev/commons@0.42.0

## 0.41.1

### Patch Changes

- @m5kdev/frontend@0.41.1
  - @m5kdev/commons@0.41.1

## 0.41.0

### Minor Changes

- 8a8efeb: Lockstep Express to 5.3.0: brace named splats, Auth-before-json, Kernel Stripe webhook raw skip, OTEL JS SDK 2, and Bull Board 9.10.4.

### Patch Changes

- Updated dependencies
- Updated dependencies [8a8efeb]
  - @m5kdev/frontend@0.41.0
  - @m5kdev/commons@0.41.0

## 0.40.2

### Patch Changes

- @m5kdev/frontend@0.40.2
  - @m5kdev/commons@0.40.2

## 0.40.1

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.40.1
  - @m5kdev/frontend@0.40.1

## 0.40.0

### Patch Changes

- Updated dependencies [2218baf]
  - @m5kdev/frontend@0.40.0
  - @m5kdev/commons@0.40.0

## 0.39.0

### Patch Changes

- @m5kdev/frontend@0.39.0
- @m5kdev/commons@0.39.0

## Unreleased

- Better Auth 1.7 boots without SCHEMA_MISMATCH: apikeys has configId (default "default"), required referenceId, and nullable userId.
- NuqsTable Filters, Group by, and Columns labels follow the active locale.
- Table filter operators such as Equals, One Of, and Is Empty follow the active locale.
- Language pickers show each language in its native name, so Polish stays Polski regardless of the UI language.

## 0.38.22

### Patch Changes

- @m5kdev/frontend@0.38.22
  - @m5kdev/commons@0.38.22

## 0.38.21

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.38.21
  - @m5kdev/frontend@0.38.21

## 0.38.20

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.38.20
  - @m5kdev/frontend@0.38.20

## 0.38.19

### Patch Changes

- @m5kdev/commons@0.38.19
  - @m5kdev/frontend@0.38.19

## 0.38.18

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.38.18
  - @m5kdev/frontend@0.38.18

## 0.38.17

### Patch Changes

- @m5kdev/commons@0.38.17
  - @m5kdev/frontend@0.38.17

## 0.38.16

### Patch Changes

- @m5kdev/frontend@0.38.16
  - @m5kdev/commons@0.38.16

## 0.38.15

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.38.15
  - @m5kdev/frontend@0.38.15

## 0.38.14

### Patch Changes

- Updated dependencies
  - @m5kdev/frontend@0.38.14
  - @m5kdev/commons@0.38.14

## 0.38.13

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.38.13
  - @m5kdev/frontend@0.38.13

## 0.38.12

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.38.12
  - @m5kdev/frontend@0.38.12

## 0.38.11

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.38.11
  - @m5kdev/frontend@0.38.11

## 0.38.10

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.38.10
  - @m5kdev/frontend@0.38.10

## 0.38.9

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.38.9
  - @m5kdev/frontend@0.38.9

## 0.38.8

### Patch Changes

- filter
- Updated dependencies
  - @m5kdev/commons@0.38.8
  - @m5kdev/frontend@0.38.8

## 0.38.7

### Patch Changes

- pl fix
- Updated dependencies
  - @m5kdev/commons@0.38.7
  - @m5kdev/frontend@0.38.7

## 0.38.6

### Patch Changes

- filters i18n
- Updated dependencies
  - @m5kdev/commons@0.38.6
  - @m5kdev/frontend@0.38.6

## 0.38.5

### Patch Changes

- accepting invite check
- Updated dependencies
  - @m5kdev/commons@0.38.5
  - @m5kdev/frontend@0.38.5

## 0.38.4

### Patch Changes

- ui reset pass fix
- Updated dependencies
  - @m5kdev/commons@0.38.4
  - @m5kdev/frontend@0.38.4

## 0.38.3

### Patch Changes

- lang fixes
- Updated dependencies
  - @m5kdev/commons@0.38.3
  - @m5kdev/frontend@0.38.3

## 0.38.2

### Patch Changes

- Better Auth 1.7 boots without SCHEMA_MISMATCH: apikeys has configId (default "default"), required referenceId, and nullable userId.
- Updated dependencies
  - @m5kdev/commons@0.38.2
  - @m5kdev/frontend@0.38.2

## 0.38.1

### Patch Changes

- - Organization owners and admins can edit member names from the members page.
- Updated dependencies
  - @m5kdev/commons@0.38.1
  - @m5kdev/frontend@0.38.1

## 0.38.0

### Minor Changes

- Every publishable package and create-m5kdev share one Semver version.

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.38.0
  - @m5kdev/frontend@0.38.0

## 0.37.4

### Patch Changes

- mcp d
- Updated dependencies
  - @m5kdev/commons@0.37.4
  - @m5kdev/frontend@0.37.4

## 0.37.3

### Patch Changes

- mcp dynamic
- Updated dependencies
  - @m5kdev/commons@0.37.3
  - @m5kdev/frontend@0.37.3

## 0.37.2

### Patch Changes

- 0.37.2
- Updated dependencies
  - @m5kdev/commons@0.37.2
  - @m5kdev/frontend@0.37.2

## 0.37.1

### Patch Changes

- 0.37.1
- Updated dependencies
  - @m5kdev/commons@0.37.1
  - @m5kdev/frontend@0.37.1

## 0.37.0

### Minor Changes

- 0.37.0

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.37.0
  - @m5kdev/frontend@0.37.0

## 0.36.0

### Minor Changes

- 0.36.0

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.36.0
  - @m5kdev/frontend@0.36.0
