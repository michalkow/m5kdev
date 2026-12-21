---
"@m5kdev/backend": patch
"create-m5kdev": patch
---

Added `/livez` for HTTP liveness without database queries and kept `/healthz` for database readiness.
New Fly configurations use `/livez` so recurring checks allow idle databases to suspend.
