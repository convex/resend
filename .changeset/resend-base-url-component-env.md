---
"@convex-dev/resend": patch
---

Add an optional `RESEND_BASE_URL` component env var to send batches to a
Resend-compatible API, such as a local emulator. Bind it with
`app.use(resend, { env: { RESEND_BASE_URL: app.env.RESEND_BASE_URL } })`.
