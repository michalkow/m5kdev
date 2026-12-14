---
slug: /
sidebar_label: Overview
---

# Build an app with m5kdev

m5kdev gives a TypeScript app a working account system, an organization for
each user's work, and a typed API from PostgreSQL to React. Start with the
generated Posts app, then add the modules your product needs.

**[Create your first app](./guides/getting-started.md)** to run the web client,
sign in locally and see the Posts list.

## Build a feature

| I want to… | Start here |
| --- | --- |
| Add a backend module to my app | [Compose the backend](./packages/backend.md) |
| Decide who owns a record | [Organizations and members](./guides/organizations-and-members.md) |
| Search, sort and paginate a list | [Query a collection](./guides/list-query-and-match-query.md) |
| Upload a user's file | [Upload and open a file](./modules/file/flow.md) |
| Run a background job and refresh the UI | [Workflow](./modules/workflow/index.md) and [Server events](./modules/server-events/index.md) |
| Generate a structured answer or stream a conversation | [AI](./modules/ai/index.md) |
| Release an app | [Deployment environments](./guides/deployment-environments.md) |
| Update an existing app | [Upgrade by release](./upgrades.md) |

## Find an API

Browse the [module reference](./modules/index.md) by capability. Each module
page follows the feature from its setup to the call your app makes. Use the
[package reference](./packages/index.md) when you know the import you need or
want to know which package to install.

The server uses Express, tRPC and Drizzle. Browser apps use React Router,
HeroUI and Tailwind. Web and Expo clients share React hooks and the server's
`AppRouter` type.

<details>
<summary>Upgrade links from earlier releases</summary>

<a id="upgrade-0-34-0" href="./upgrades#upgrade-0-34-0">0.34.0</a>

<a id="upgrade-0-35-0" href="./upgrades#upgrade-0-35-0">0.35.0</a>

<a id="upgrade-0-36-0" href="./upgrades#upgrade-0-36-0">0.36.0</a>

<a id="upgrade-0-37-0" href="./upgrades#upgrade-0-37-0">0.37.0</a>

<a id="upgrade-0-38-0" href="./upgrades#upgrade-0-38-0">0.38.0</a>

<a id="upgrade-0-38-9" href="./upgrades#upgrade-0-38-9">0.38.9</a>

<a id="upgrade-0-38-11" href="./upgrades#upgrade-0-38-11">0.38.11</a>

<a id="upgrade-0-38-13" href="./upgrades#upgrade-0-38-13">0.38.13</a>

<a id="upgrade-0-38-15" href="./upgrades#upgrade-0-38-15">0.38.15</a>

<a id="upgrade-0-38-20" href="./upgrades#upgrade-0-38-20">0.38.20</a>

<a id="upgrade-0-38-21" href="./upgrades#upgrade-0-38-21">0.38.21</a>

<a id="upgrade-0-39-0" href="./upgrades#upgrade-0-39-0">0.39.0</a>

<a id="upgrade-0-40-0" href="./upgrades#upgrade-0-40-0">0.40.0</a>

<a id="upgrade-0-40-1" href="./upgrades#upgrade-0-40-1">0.40.1</a>

<a id="upgrade-0-40-2" href="./upgrades#upgrade-0-40-2">0.40.2</a>

<a id="upgrade-0-41-0" href="./upgrades#upgrade-0-41-0">0.41.0</a>

<a id="upgrade-0-42-0" href="./upgrades#upgrade-0-42-0">0.42.0</a>

<a id="upgrade-0-44-0" href="./upgrades#upgrade-0-44-0">0.44.0</a>

<a id="upgrade-0-45-0" href="./upgrades#upgrade-0-45-0">0.45.0</a>

<a id="upgrade-0-45-1" href="./upgrades#upgrade-0-45-1">0.45.1</a>

<a id="upgrade-0-45-3" href="./upgrades#upgrade-0-45-3">0.45.3</a>

<a id="upgrade-0-45-6" href="./upgrades#upgrade-0-45-6">0.45.6</a>

<a id="upgrade-0-46-0" href="./upgrades#upgrade-0-46-0">0.46.0</a>

<a id="upgrade-0-48-0" href="./upgrades#upgrade-0-48-0">0.48.0</a>

<a id="upgrade-0-50-0" href="./upgrades#upgrade-0-50-0">0.50.0</a>

<a id="upgrade-0-51-0" href="./upgrades#upgrade-0-51-0">0.51.0</a>

</details>
