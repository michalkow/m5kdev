## fix-pr
Reproduce it and confirm you see the user's exact symptom. Save the failing steps and sanitized inputs.
## m5kdev-update
Working directory is the consumer app root, and .m5kdev.json exists. Node is 24 or newer. pnpm is on PATH. Read the migration guides and use the exact target version.
## release-upgrade
Pull before publishing. Keep the release environment in one shell. Run the upgrade only after publish succeeds.
## push-to-production
The release pull request is from main to production. Nothing else targets production.
