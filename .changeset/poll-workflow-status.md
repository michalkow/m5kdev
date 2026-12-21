---
"@m5kdev/backend": patch
"@m5kdev/commons": patch
---

Added workflow.statuses and the workflow_get_status MCP tool so clients can check up to 50 of their jobs without retrieving inputs, outputs or internal errors.

Applications using WorkflowModule with MCP gain a new catalog entry on upgrade. Review grants before rollout. The tool checks User and Deployment environment, and can report that User's progress across Organizations.
