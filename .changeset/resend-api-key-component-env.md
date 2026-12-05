---
"@convex-dev/resend": patch
---

Add optional `RESEND_API_KEY` and `RESEND_WEBHOOK_SECRET` component env vars.
When set, the component uses them in place of the values forwarded by the
client, and verifies webhook requests itself. The `apiKey` and `webhookSecret`
options on `Resend` are deprecated (#165).

To migrate, bind the env vars in `convex/convex.config.ts`. You can keep the
same deployment env vars:

```ts
const app = defineApp({
  env: {
    RESEND_API_KEY: v.string(),
    RESEND_WEBHOOK_SECRET: v.optional(v.string()),
  },
});
app.use(resend, {
  env: {
    RESEND_API_KEY: app.env.RESEND_API_KEY,
    RESEND_WEBHOOK_SECRET: app.env.RESEND_WEBHOOK_SECRET,
  },
});
```

Existing setups keep working: if a component env var is not set, the component
falls back to the value passed by the client (the `apiKey` or `webhookSecret`
option, or your app's `process.env`) and logs a deprecation warning. Client-side
forwarding of both will be removed in a future major version.
