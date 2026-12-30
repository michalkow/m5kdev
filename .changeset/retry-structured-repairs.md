---
"@m5kdev/backend": patch
---

Retry transient connection failures wrapped by the AI provider while reading a response. Advance through the configured repair models when structured output repeatedly fails strict validation, within the existing repair budget.
