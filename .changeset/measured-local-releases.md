---
"@m5kdev/backend": patch
"create-m5kdev": patch
---

Validate the Fly executable before starting a local release and use it throughout deployment.
Report pending PostgreSQL migrations against remote main without applying them.
Record release stage timings and available machine image digests across retries and resumes.
Reuse dependency layers when rebuilding generated apps for another environment.
