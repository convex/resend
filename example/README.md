# Example Resend component deployment

It's a simple one. The meat is in the `convex/` directory. If you want to fire
it up, here's how:

1. Run `npx convex init` to create a deployment.
2. Grab a Resend API key and set it in your deployment environment, since the
   example requires it to deploy: `npx convex env set RESEND_API_KEY re_...`.
   Set `RESEND_WEBHOOK_SECRET` too if you want to receive webhook events.
3. Run `npm run dev`.
4. Go mess around in your Convex dashboard with `testBatch`. There is no UI!
