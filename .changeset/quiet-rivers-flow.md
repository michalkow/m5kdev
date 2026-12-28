---
"create-m5kdev": patch
"@m5kdev/backend": patch
"@m5kdev/frontend": patch
---

Landing upgrades preserve existing credentials and generate a fresh secret for each app that needs one.
Starter mounts test routes only for explicit local Playwright profiles.
Notification inbox and preference reads use the active organization for both requests and cached results.
Support holds public staff reply previews until publication even when translation is skipped.
Inbound callbacks keep the first recorded outcome when a delivery races a timeout or provider failure.
