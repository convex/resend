---
"@convex-dev/resend": minor
---

Add an optional `RESEND_API_KEY` component env var. Pass it with
`app.use(resend, { env: { RESEND_API_KEY: app.env.RESEND_API_KEY } })`. When
set, the component uses it in place of the key forwarded by the client. The
`apiKey` option on `Resend` is deprecated and still works as a fallback, with a
warning.
