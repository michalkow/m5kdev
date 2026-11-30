---
"@m5kdev/backend": patch
---

Acknowledge verified Stripe webhook events for Customers not linked to an Organization in the current environment, avoiding retries and billing side effects for account-wide events owned elsewhere while preserving failures for linked Customers and manual synchronization.
