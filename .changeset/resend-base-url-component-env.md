---
"@convex-dev/resend": patch
---

Add an optional `RESEND_BASE_URL` component env var to send batches to a
Resend-compatible API, such as a local emulator, instead of
`https://api.resend.com`. Declare it in your app and pass it to the component in
`convex/convex.config.ts` (#169):

```ts
const app = defineApp({
  env: {
    RESEND_API_KEY: v.string(),
    RESEND_BASE_URL: v.optional(v.string()),
  },
});
app.use(resend, {
  env: {
    RESEND_API_KEY: app.env.RESEND_API_KEY,
    RESEND_BASE_URL: app.env.RESEND_BASE_URL,
  },
});
```

Then set `RESEND_BASE_URL` only on the deployments that should use it.
