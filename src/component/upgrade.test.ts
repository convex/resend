/// <reference types="vite/client" />
// Upgrading from versions that forwarded the API key from the client: those
// versions stored the key in the `lastOptions` row and in the args of queued
// `callResendAPIWithBatch` workpool jobs. Data in those shapes must still
// validate and send after upgrading, before and after the app binds the
// component's RESEND_API_KEY env var.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { convexTest } from "convex-test";
import rateLimiter from "@convex-dev/rate-limiter/test";
import workpool from "@convex-dev/workpool/test";
import { api, internal } from "./_generated/api.js";
import schema from "./schema.js";
import { modules } from "./setup.test.js";

// The `options` shape older versions wrote, where `apiKey` was required.
const oldOptions = {
  apiKey: "old-key",
  initialBackoffMs: 1000,
  retryAttempts: 3,
  testMode: true,
};

function setup() {
  const t = convexTest(schema, modules);
  rateLimiter.register(t, "rateLimiter");
  workpool.register(t, "emailWorkpool");
  workpool.register(t, "callbackWorkpool");
  return t;
}

let fetchMock: ReturnType<typeof vi.fn<typeof fetch>>;
let warn: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("RESEND_BASE_URL", "");
  vi.stubEnv("RESEND_API_KEY", "");
  fetchMock = vi.fn<typeof fetch>().mockImplementation(
    async () =>
      new Response(JSON.stringify({ data: [{ id: "resend-id" }] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
  );
  vi.stubGlobal("fetch", fetchMock);
  warn = vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

function sentAuthorization() {
  expect(fetchMock).toHaveBeenCalledOnce();
  const init = fetchMock.mock.calls[0][1] as RequestInit;
  return (init.headers as Record<string, string>).Authorization;
}

const deprecationWarning = expect.stringContaining(
  "Set RESEND_API_KEY as component env",
);

// An email already handed to the workpool, as `makeBatch` leaves it.
async function insertQueuedEmail(t: ReturnType<typeof setup>) {
  return t.run(async (ctx) => {
    const text = await ctx.db.insert("content", {
      content: new TextEncoder().encode("Hello").buffer as ArrayBuffer,
      mimeType: "text/plain",
    });
    return ctx.db.insert("emails", {
      from: "sender@example.com",
      to: ["delivered@resend.dev"],
      subject: "Queued before the upgrade",
      replyTo: [],
      text,
      status: "queued",
      complained: false,
      opened: false,
      segment: 1,
      finalizedAt: Number.MAX_SAFE_INTEGER,
    });
  });
}

describe("upgrading from a version that forwarded the API key", () => {
  test("a lastOptions row in the old shape still validates", async () => {
    const t = setup();
    await t.run((ctx) => ctx.db.insert("lastOptions", { options: oldOptions }));
    const rows = await t.run((ctx) => ctx.db.query("lastOptions").collect());
    expect(rows).toEqual([expect.objectContaining({ options: oldOptions })]);
  });

  test("a batch job queued by the old version sends with its stored key", async () => {
    const t = setup();
    const email = await insertQueuedEmail(t);
    // The args older versions' makeBatch enqueued.
    await t.action(internal.lib.callResendAPIWithBatch, {
      apiKey: "old-job-key",
      emails: [email],
    });
    expect(sentAuthorization()).toBe("Bearer old-job-key");
    expect(warn).toHaveBeenCalledWith(deprecationWarning);
  });

  test("a batch job queued by the old version uses the component env once bound", async () => {
    vi.stubEnv("RESEND_API_KEY", "env-key");
    const t = setup();
    const email = await insertQueuedEmail(t);
    await t.action(internal.lib.callResendAPIWithBatch, {
      apiKey: "old-job-key",
      emails: [email],
    });
    expect(sentAuthorization()).toBe("Bearer env-key");
    expect(warn).not.toHaveBeenCalled();
  });

  test("without the env bound, sends go through the stored row and workpool with the forwarded key", async () => {
    const t = setup();
    await t.run((ctx) => ctx.db.insert("lastOptions", { options: oldOptions }));
    // What an unconfigured app's client sends after upgrading: the same
    // options, key included.
    await t.mutation(api.lib.sendEmail, {
      options: oldOptions,
      from: "sender@example.com",
      to: ["delivered@resend.dev"],
      subject: "After the upgrade",
      text: "Hello",
    });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(sentAuthorization()).toBe("Bearer old-key");
    expect(warn).toHaveBeenCalledWith(deprecationWarning);
  });

  test("with the env bound, the component env wins over a key in the old row", async () => {
    vi.stubEnv("RESEND_API_KEY", "env-key");
    const t = setup();
    await t.run((ctx) => ctx.db.insert("lastOptions", { options: oldOptions }));
    // The client still forwards the key it reads from the deployment env.
    await t.mutation(api.lib.sendEmail, {
      options: oldOptions,
      from: "sender@example.com",
      to: ["delivered@resend.dev"],
      subject: "After binding the env",
      text: "Hello",
    });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(sentAuthorization()).toBe("Bearer env-key");
    expect(warn).not.toHaveBeenCalled();
  });
});
