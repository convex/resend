# Changelog

## 0.2.11

### Patch Changes

- Add optional `RESEND_API_KEY` and `RESEND_WEBHOOK_SECRET` component env vars.
  When set, the component uses them in place of the values forwarded by the
  client, and verifies webhook requests itself. The `apiKey` and `webhookSecret`
  options on `Resend` are deprecated
  ([#165](https://github.com/convex/resend/issues/165)).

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
  option, or your app's `process.env`) and logs a deprecation warning.
  Client-side forwarding of both will be removed in a future major version.

- Add an optional `RESEND_BASE_URL` component env var to send batches to a
  Resend-compatible API, such as a local emulator, instead of
  `https://api.resend.com`. Declare it in your app and pass it to the component
  in `convex/convex.config.ts`
  ([#169](https://github.com/convex/resend/issues/169)):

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

- Update the internal Workpool dependency to 0.5.x. This requires Convex 1.47 or
  later.

## 0.2.10

- Register child components in /test entrypoint (#127)

## 0.2.9

- Updates the /test entrypoint for compatibility with convex-test's new
  `defineTestApp` capability.

## 0.2.8

- Added an optional `idempotencyKey` to `sendEmail` for enqueue-time dedupe: a
  duplicate enqueue with the same key returns the existing `EmailId` instead of
  sending twice (#107).

## 0.2.7

- Bumps Workpool dependency and convex peer dependency

## 0.2.6

- forward message_id from Resend webhook payloads to onEmailEvent (#101)

## 0.2.5

- Support ActionCtx in public API methods (#98)

## 0.2.4

- Fixed an issue in `resend.sendEmailManually` where the `cc` and `bcc` fields
  would not be persisted to the database (thanks @zxt-tzx!)

## 0.2.3

- Fixed example code for destructuring resendSDK's response
- Fixed receiving webhooks responses for emails if you only use the manual
  method

## 0.2.2

- Improved confusing docs which didn't have correct usage for the resendSdk.

## 0.2.1

- Support for templates and template variables.
- Allows passing multiple recipients in to/cc/bcc.

## 0.2.0

- Adds /test and /\_generated/component.js entrypoints
- Drops commonjs support
- Improves source mapping for generated files
- Changes to a statically generated component API
