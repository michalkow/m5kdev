---
"@m5kdev/backend": patch
"@m5kdev/commons": patch
"@m5kdev/email": patch
"@m5kdev/experience-reference": patch
"@m5kdev/expo": patch
"@m5kdev/frontend": patch
"@m5kdev/module-clay": patch
"@m5kdev/module-docx": patch
"@m5kdev/module-social": patch
"@m5kdev/module-video": patch
"@m5kdev/web-ui": patch
"create-m5kdev": patch
---

Permission checks now share one decision path for single records, filtered collections and paginated results.
Waitlist signup verifies the proof against the validated invitation and respects custom repository denials.
Apps such as Starter Expo can refresh sessions without initializing i18next or triggering a translation error.
Clay now reports a failed outbound delivery immediately and preserves the upstream cause instead of waiting for a callback timeout.
Generated Playwright tests check the MCP tools available for the selected modules.
Shared client controls, schema helpers, email templates and media adapters reuse common implementations.
The reference app reuses its validated startup configuration without requesting it a second time.
