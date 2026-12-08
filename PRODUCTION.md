# What I'd change before real users

LendLoop is take-home sized. These are the changes I'd make for production, roughly in priority order.

1. **Real notifications.** Replace the mock n8n nodes with a transactional email provider (Postmark/Resend) and per-user notification preferences. Add an unsubscribe link to reminders.
2. **Rate limiting.** Limit `loans.request`, `tools.report` and `loans.openDispute` per user (e.g. `@convex-dev/rate-limiter`) and add a per-IP limit on `/webhooks/*`.
3. **Secret rotation.** Accept two `N8N_WEBHOOK_SECRET` values during rotation (`current`, `previous`) and add a key id header.
4. **Observability.** Sentry on Next.js, Convex log streams to Datadog/Axiom, an alert when `notification_failed` or the n8n error workflow fires more than N times per hour. Logs already carry ids only.
5. **Queues instead of ad-hoc retries.** Move outbound delivery to the Convex Workpool/Action Retrier component for bounded concurrency and dead-letter handling.
6. **Moderation at scale.** Pagination on all moderator lists, a reason taxonomy for reports, auto-hiding a listing after N independent reports, and appeals.
7. **Images.** Upload to Convex file storage with type/size checks instead of free-text URLs; strip EXIF location data.
8. **Privacy operations.** Data export and delete flows, retention limits on `auditLogs`/`automationEvents`, and a DPA with every processor (Clerk, Convex, email provider).
9. **n8n hardening.** Run n8n behind HTTPS with `N8N_SECURE_COOKIE=true`, SSO for the editor, and store the HMAC secret in an external secrets manager instead of container env.
10. **Backups & environments.** Scheduled Convex backups, separate Clerk/Convex/n8n instances for staging and production, preview deployments per PR.
11. **CI.** GitHub Actions running `lint`, `typecheck`, `test` and `convex codegen --typecheck enable` on every PR.
