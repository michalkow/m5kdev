---
"@m5kdev/backend": patch
---

Report terminal workflow failures to PostHog even when the handler returns or throws a 4xx ServerError, preserving the original cause and job context while keeping intermediate retries out of Error Tracking.
