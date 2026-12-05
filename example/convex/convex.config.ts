import { defineApp } from "convex/server";
import { v } from "convex/values";
import resend from "@convex-dev/resend/convex.config";

const app = defineApp({
  env: {
    RESEND_API_KEY: v.string(),
    RESEND_WEBHOOK_SECRET: v.optional(v.string()),
    // Optional: point the component at a Resend-compatible API, such as a
    // local emulator. Unset means https://api.resend.com.
    RESEND_BASE_URL: v.optional(v.string()),
  },
});
app.use(resend, {
  env: {
    RESEND_API_KEY: app.env.RESEND_API_KEY,
    RESEND_WEBHOOK_SECRET: app.env.RESEND_WEBHOOK_SECRET,
    RESEND_BASE_URL: app.env.RESEND_BASE_URL,
  },
});

export default app;
