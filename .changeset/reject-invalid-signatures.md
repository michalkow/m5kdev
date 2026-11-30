---
"@m5kdev/backend": patch
---

Reject invalid Stripe webhook signatures with HTTP 400 without reporting internal exceptions, while preserving HTTP 500 responses and error reporting for server configuration and unexpected verification failures.
