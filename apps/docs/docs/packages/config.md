# @m5kdev/config

Extend the preset that matches your package. For example, a Vite app can start its `tsconfig.json` with:

```json
{
  "extends": "@m5kdev/config/tsconfig.vite.json",
  "include": ["src"]
}
```

| Preset | Consumer |
| --- | --- |
| `tsconfig.base.json` | Shared TypeScript defaults |
| `tsconfig.node.json` | Node.js packages |
| `tsconfig.react.json` | React components |
| `tsconfig.vite.json` | Vite browser apps |

Keep project-specific include paths and build output settings in the consuming workspace.
