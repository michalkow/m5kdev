# Packages

Choose a package by the code you are writing. The generated workspace already pins compatible versions in its pnpm catalog.

| Package | Use it to |
| --- | --- |
| [create-m5kdev](./cli.md) | Create an app, check its configuration or upgrade it. |
| [@m5kdev/backend](./backend.md) | Register modules, build a typed API and manage the server lifecycle. |
| [@m5kdev/commons](./commons.md) | Share validation and constants between server and clients. |
| [@m5kdev/frontend](./frontend.md) | Use the same session, query and upload hooks on web and native. |
| [@m5kdev/web-ui](./web-ui.md) | Render a web app shell, feature screens and URL-driven tables. |
| [@m5kdev/expo](./expo.md) | Add native notifications and guest Support to an Expo app. |
| [@m5kdev/email](./email.md) | Render branded email templates. |
| [@m5kdev/config](./config.md) | Extend a TypeScript configuration for your target runtime. |

## Optional Backend Modules

Pin the package to your framework release in the workspace catalog and reference
it with `catalog:` in the server's dependencies. Import its module class from
the package and add it to the same module array as your Core Modules.

| Package | Task |
| --- | --- |
| `@m5kdev/module-clay` | [Enrich a row with Clay](../modules/clay/index.md) |
| `@m5kdev/module-docx` | [Convert Word documents to Markdown](../modules/docx/index.md) |
| `@m5kdev/module-pdf` | [Extract text from PDFs](../modules/pdf/index.md) |
| `@m5kdev/module-social` | [Publish from a linked social account](../modules/social/index.md) |
| `@m5kdev/module-video` | [Trim or convert media](../modules/video/index.md) |
