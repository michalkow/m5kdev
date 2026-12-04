# Support chat Markdown verification

## Scope

Against baseline `e3969902ef898639d253f47fee45e7c9f23f16f9`, Support now renders
CommonMark in message bodies, originals and viewing translations. The built-in
assistant is instructed to produce Markdown and link to retrieved public guides
using their canonical URLs. Translation instructions preserve formatting and link
destinations. Standalone client guidance and Starter's en/en-GB Support, Support
desk and Support API guides describe the format.

## Reproduce the artifact checks

After `pnpm install --frozen-lockfile` and `pnpm build:packages`:

```sh
pnpm --filter @m5kdev/web-ui test --runInBand SupportMessageList.test.tsx
node scripts/verify-support-agent.mjs
node scripts/verify-support-markdown.mjs
```

The transcript regression first failed because `**Settings**` remained literal
text. It now renders strong/emphasis elements, numbered steps, inline/fenced code
and clickable documentation links. Originals and viewing translations render the
same way. Tests also cover all author kinds, escaped HTML, blocked JavaScript
links, disabled inline images and redacted bodies/originals/translations.

The built-provider check first failed because the actual model request lacked
Markdown instructions. It now observes Markdown and link instructions at the
synthetic OpenRouter request boundary, runs the installed Mastra search/read loop,
and preserves a Markdown reply with its canonical link and citations. Its existing
allowance-exhaustion case intentionally logs an error and exits successfully.
This verifies wiring and preservation, not the quality of a hosted model's prose.

The layout script renders the **built** SupportMessageList with the Starter's
actual Tailwind/HeroUI CSS in headless Chrome. It checks light/dark themes at
360px and 1280px: bold labels, numbered steps, underlined documentation links,
no page overflow, and horizontal scrolling inside long code blocks. It blocks
all browser network requests and asserts none occurred. HTML is visible text;
inline images are absent. Screenshots and `result.json` are written under the
system temporary directory's `m5kdev-support-markdown` folder. The 360px dark
screenshot was visually inspected.

## Package and documentation checks

- `pnpm build:packages`: 12 build tasks passed. Backend and web-ui were rebuilt
  after their final source changes.
- Backend and web-ui `check-types`: passed.
- Full package tests: backend 1,321, frontend 44, web-ui 123, CLI 188 tests.
  The initial backend run passed 1,320 and failed one migration credential-log
  assertion because the local test URL omitted a username. The complete migration
  suite (8 tests) then passed with an explicit local username. The other package
  suites passed; CLI retained its 2 pre-existing skips.
- `pnpm --filter @starter-app/docs build`: en and en-GB passed, including the
  generated documentation manifest.
- `pnpm --filter m5kdev-docs build`: framework guides passed.
- Changed TypeScript/JavaScript files passed Biome and `git diff --check`.

PostgreSQL 17 with pgvector ran in a task-owned disposable cluster on
`127.0.0.1:57439`; Redis ran on `127.0.0.1:57389`. Test schemas were isolated.
The task made no app-table migration or deployment. The checks use synthetic
model responses and local services; hosted database/storage/model/telemetry usage
was zero. No shared hosted allowances were consumed. The local services were
stopped after verification. A full authenticated application journey and hosted
model quality evaluation were outside this verification scope.

## Implementation review

Standards review found one P3: the new Markdown renderer used a raw anchor where
the repository prefers HeroUI's equivalent primitive. The shared renderer now
uses HeroUI `Link`, retaining inherited bubble color, underlining and safe new-tab
attributes. Focused transcript tests, web-ui types/build and the built layout
check were repeated after the fix. Spec review found no missing requirements,
incorrect behavior or scope creep. No review finding remains outstanding.
