---
"@m5kdev/backend": patch
"@m5kdev/web-ui": patch
---

Defer automatic owner Organization creation when signup has a live email invitation, and offer verified Users a primary invitation-join action before shared protected routes and billing paywalls. Creating a separate Organization is an explicit secondary action with subscription guidance, preserved signup billing intent, and duplicate-submission protection.
