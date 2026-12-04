---
"@convex-dev/resend": minor
---

Add optional `RESEND_API_KEY` and `RESEND_WEBHOOK_SECRET` component env vars.
Pass them with
`app.use(resend, { env: { RESEND_API_KEY: app.env.RESEND_API_KEY, RESEND_WEBHOOK_SECRET: app.env.RESEND_WEBHOOK_SECRET } })`.
When set, the component uses them in place of the values forwarded by the
client, and verifies webhook requests itself. The `apiKey` and `webhookSecret`
options on `Resend` are deprecated and still work as a fallback, with a warning.
