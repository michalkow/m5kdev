---
"@m5kdev/backend": patch
"create-m5kdev": patch
---

Added `AIService.generateExtractedObject` and `createExtractedObjectPromptParams` to configure research and structured extraction in one prompt file with separate instructions and model choices.

Generated apps now include guidance on setting generous initial timeouts and reviewing successful production traces before reducing them. Server instructions explain when to separate research from extraction, how to validate structured output and when to set output token limits.
