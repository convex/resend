import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { defineSchema, defineTable } from "convex/server";
import { defineTestApp } from "convex-test";
import { Resend, vOnEmailEventArgs, type EmailEvent } from "./index.js";
import resendTest from "../test.js";
import { Webhook } from "svix";

const app = defineTestApp({
  schema: defineSchema({
    events: defineTable(vOnEmailEventArgs),
  }),
  components: {
    resend: resendTest,
    customResend: resendTest,
  },
});
const { createTest, internal } = app.defineModules({
  callbacks: {
    onEmailEvent: app.internalMutation({
      args: vOnEmailEventArgs,
      handler: async (ctx, args) => {
        await ctx.db.insert("events", args);
      },
    }),
  },
});

describe("Resend test registration", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubEnv("RESEND_BASE_URL", "");
    vi.stubEnv("RESEND_API_KEY", "");
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  test.each(["resend", "customResend"] as const)(
    "sends queued emails and runs callbacks with component name %s",
    async (name) => {
      const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
        new Response(JSON.stringify({ data: [{ id: "test-resend-id" }] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
      vi.stubGlobal("fetch", fetchMock);

      const t = createTest();
      const component = app.components[name];
      const resend = new Resend(component, {
        apiKey: "test-api-key",
        onEmailEvent: internal.callbacks.onEmailEvent,
      });
      const emailId = await t.run((ctx) =>
        resend.sendEmail(ctx, {
          from: "sender@example.com",
          to: "delivered@resend.dev",
          subject: "Test email",
          text: "Hello from convex-test",
        }),
      );
      expect(await t.run((ctx) => resend.status(ctx, emailId))).toMatchObject({
        status: "waiting",
      });

      await t.finishAllScheduledFunctions(vi.runAllTimers);

      expect(await t.run((ctx) => resend.get(ctx, emailId))).toMatchObject({
        status: "sent",
        resendId: "test-resend-id",
      });
      expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
        "https://api.resend.com/emails/batch",
        expect.objectContaining({
          method: "POST",
          headers: expect.objectContaining({
            Authorization: "Bearer test-api-key",
          }),
        }),
      );

      const event: EmailEvent = {
        type: "email.delivered",
        created_at: new Date().toISOString(),
        data: {
          created_at: new Date().toISOString(),
          email_id: "test-resend-id",
          from: "sender@example.com",
          to: ["delivered@resend.dev"],
          subject: "Test email",
        },
      };
      await t.mutation(component.lib.handleEmailEvent, { event });
      await t.finishAllScheduledFunctions(vi.runAllTimers);

      expect(await t.run((ctx) => resend.status(ctx, emailId))).toMatchObject({
        status: "delivered",
      });
      const events = await t.run((ctx) => ctx.db.query("events").collect());
      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({ id: emailId, event });
    },
  );
});

describe("RESEND_API_KEY component env", () => {
  let fetchMock: ReturnType<typeof vi.fn<typeof fetch>>;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubEnv("RESEND_BASE_URL", "");
    vi.stubEnv("RESEND_API_KEY", "");
    fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ data: [{ id: "test-resend-id" }] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  async function sendOne(resend: Resend) {
    const t = createTest();
    await t.run((ctx) =>
      resend.sendEmail(ctx, {
        from: "sender@example.com",
        to: "delivered@resend.dev",
        subject: "Test email",
        text: "Hello",
      }),
    );
    await t.finishAllScheduledFunctions(vi.runAllTimers);
  }

  function sentAuthorization() {
    expect(fetchMock).toHaveBeenCalledOnce();
    const init = fetchMock.mock.calls[0][1] as RequestInit;
    return (init.headers as Record<string, string>).Authorization;
  }

  test("uses the component env when the client has no key", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    // Construct the client before setting the env, so it has no key to forward.
    const resend = new Resend(app.components.resend);
    vi.stubEnv("RESEND_API_KEY", "env-key");
    await sendOne(resend);
    expect(sentAuthorization()).toBe("Bearer env-key");
    expect(warn).not.toHaveBeenCalled();
  });

  test("prefers the component env over the deprecated apiKey option", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubEnv("RESEND_API_KEY", "env-key");
    await sendOne(new Resend(app.components.resend, { apiKey: "option-key" }));
    expect(sentAuthorization()).toBe("Bearer env-key");
    // The forwarded key is ignored without a warning once the env is set.
    expect(warn).not.toHaveBeenCalled();
  });

  test("upgrade without binding the env: forwards the key from the app's process.env", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    // The app sets RESEND_API_KEY on the deployment and passes no option, so
    // the client reads it at construction...
    vi.stubEnv("RESEND_API_KEY", "app-env-key");
    const resend = new Resend(app.components.resend);
    // ...but convex.config.ts doesn't bind it, so the component's env is empty.
    vi.stubEnv("RESEND_API_KEY", "");
    await sendOne(resend);
    expect(sentAuthorization()).toBe("Bearer app-env-key");
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("Set RESEND_API_KEY as component env"),
    );
  });

  test("falls back to the deprecated apiKey option with a warning", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await sendOne(new Resend(app.components.resend, { apiKey: "option-key" }));
    expect(sentAuthorization()).toBe("Bearer option-key");
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("Set RESEND_API_KEY as component env"),
    );
  });

  test.each(["http://127.0.0.1:4100", "http://127.0.0.1:4100/"])(
    "sends batches to the RESEND_BASE_URL component env %s",
    async (baseUrl) => {
      vi.stubEnv("RESEND_API_KEY", "env-key");
      vi.stubEnv("RESEND_BASE_URL", baseUrl);
      await sendOne(new Resend(app.components.resend));
      expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
        "http://127.0.0.1:4100/emails/batch",
        expect.objectContaining({ method: "POST" }),
      );
    },
  );

  test("sends batches to api.resend.com when RESEND_BASE_URL is not set", async () => {
    vi.stubEnv("RESEND_API_KEY", "env-key");
    await sendOne(new Resend(app.components.resend));
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
      "https://api.resend.com/emails/batch",
      expect.objectContaining({ method: "POST" }),
    );
  });

  test("rejects sendEmail when no key is set anywhere", async () => {
    const t = createTest();
    const resend = new Resend(app.components.resend);
    await expect(
      t.run((ctx) =>
        resend.sendEmail(ctx, {
          from: "sender@example.com",
          to: "delivered@resend.dev",
          subject: "Test email",
          text: "Hello",
        }),
      ),
    ).rejects.toThrow(/RESEND_API_KEY is not set/);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("RESEND_WEBHOOK_SECRET component env", () => {
  const envSecret = `whsec_${btoa("env-webhook-secret")}`;
  const optionSecret = `whsec_${btoa("option-webhook-secret")}`;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubEnv("RESEND_BASE_URL", "");
    vi.stubEnv("RESEND_API_KEY", "env-key");
    vi.stubEnv("RESEND_WEBHOOK_SECRET", "");
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>().mockResolvedValue(
        new Response(JSON.stringify({ data: [{ id: "test-resend-id" }] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    );
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  function signedRequest(secret: string) {
    const body = JSON.stringify({
      type: "email.delivered",
      created_at: new Date().toISOString(),
      data: {
        created_at: new Date().toISOString(),
        email_id: "test-resend-id",
        from: "sender@example.com",
        to: ["delivered@resend.dev"],
        subject: "Test email",
      },
    } satisfies EmailEvent);
    const svixId = "msg_test";
    const timestamp = new Date();
    const signature = new Webhook(secret).sign(svixId, timestamp, body);
    return new Request("https://example.com/resend-webhook", {
      method: "POST",
      body,
      headers: {
        "svix-id": svixId,
        "svix-timestamp": Math.floor(timestamp.getTime() / 1000).toString(),
        "svix-signature": signature,
      },
    });
  }

  async function sentEmail(resend: Resend) {
    const t = createTest();
    const emailId = await t.run((ctx) =>
      resend.sendEmail(ctx, {
        from: "sender@example.com",
        to: "delivered@resend.dev",
        subject: "Test email",
        text: "Hello",
      }),
    );
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    return { t, emailId };
  }

  test("verifies with the component env when the client has no secret", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    // Construct the client before setting the env, so it has no secret to
    // forward.
    const resend = new Resend(app.components.resend);
    vi.stubEnv("RESEND_WEBHOOK_SECRET", envSecret);
    const { t, emailId } = await sentEmail(resend);
    const status = await t.run((ctx) =>
      resend
        .handleResendEventWebhook(ctx, signedRequest(envSecret))
        .then((r) => r.status),
    );
    expect(status).toBe(201);
    expect(await t.run((ctx) => resend.status(ctx, emailId))).toMatchObject({
      status: "delivered",
    });
    expect(warn).not.toHaveBeenCalled();
  });

  test("prefers the component env over the deprecated webhookSecret option", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubEnv("RESEND_WEBHOOK_SECRET", envSecret);
    const resend = new Resend(app.components.resend, {
      webhookSecret: optionSecret,
    });
    const { t } = await sentEmail(resend);
    await expect(
      t.run((ctx) =>
        resend.handleResendEventWebhook(ctx, signedRequest(optionSecret)),
      ),
    ).rejects.toThrow();
    const status = await t.run((ctx) =>
      resend
        .handleResendEventWebhook(ctx, signedRequest(envSecret))
        .then((r) => r.status),
    );
    expect(status).toBe(201);
    // The forwarded secret is ignored without a warning once the env is set.
    expect(warn).not.toHaveBeenCalled();
  });

  test("upgrade without binding the env: verifies with the secret from the app's process.env", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    // The client reads RESEND_WEBHOOK_SECRET from the deployment at
    // construction, but the component's env is not bound.
    vi.stubEnv("RESEND_WEBHOOK_SECRET", optionSecret);
    const resend = new Resend(app.components.resend);
    vi.stubEnv("RESEND_WEBHOOK_SECRET", "");
    const { t, emailId } = await sentEmail(resend);
    const status = await t.run((ctx) =>
      resend
        .handleResendEventWebhook(ctx, signedRequest(optionSecret))
        .then((r) => r.status),
    );
    expect(status).toBe(201);
    expect(await t.run((ctx) => resend.status(ctx, emailId))).toMatchObject({
      status: "delivered",
    });
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("Set RESEND_WEBHOOK_SECRET as component env"),
    );
  });

  test("falls back to the deprecated webhookSecret option with a warning", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const resend = new Resend(app.components.resend, {
      webhookSecret: optionSecret,
    });
    const { t, emailId } = await sentEmail(resend);
    const status = await t.run((ctx) =>
      resend
        .handleResendEventWebhook(ctx, signedRequest(optionSecret))
        .then((r) => r.status),
    );
    expect(status).toBe(201);
    expect(await t.run((ctx) => resend.status(ctx, emailId))).toMatchObject({
      status: "delivered",
    });
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("Set RESEND_WEBHOOK_SECRET as component env"),
    );
  });

  test("rejects a webhook signed with the wrong secret", async () => {
    vi.stubEnv("RESEND_WEBHOOK_SECRET", envSecret);
    const resend = new Resend(app.components.resend);
    const { t, emailId } = await sentEmail(resend);
    await expect(
      t.run((ctx) =>
        resend.handleResendEventWebhook(ctx, signedRequest(optionSecret)),
      ),
    ).rejects.toThrow();
    expect(await t.run((ctx) => resend.status(ctx, emailId))).toMatchObject({
      status: "sent",
    });
  });

  test("rejects webhooks when no secret is set anywhere", async () => {
    const resend = new Resend(app.components.resend);
    const { t } = await sentEmail(resend);
    await expect(
      t.run((ctx) =>
        resend.handleResendEventWebhook(ctx, signedRequest(envSecret)),
      ),
    ).rejects.toThrow(/RESEND_WEBHOOK_SECRET is not set/);
  });
});
