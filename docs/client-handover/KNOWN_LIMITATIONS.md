# MessMate — Known Limitations

1. **Installable PWA (Not Native APK):** MessMate is an installable Progressive Web App, not a compiled native Android `.apk`.
2. **Manual UPI Verification:** Payment verification is manual by an Admin checking their bank/UPI app; no automated payment gateway webhook is integrated.
3. **Single-Instance Cron:** `node-cron` jobs run in-process; if Render is scaled to multiple instances, a distributed lock should be added.
4. **Dependency Audit:** `backend` has 5 high-severity npm audit findings (`xlsx`, `deepmerge-ts`, `effect` via `@prisma/config`) with no non-breaking upstream fix for `xlsx` at this time.
5. **Live Deployment Pending:** Production Render/Vercel URLs have not been deployed or live-tested in this local workspace.
