import { describe, expect, it, vi } from "vitest";
import { getModel } from "../src/ai-models";
import { chatContext, chatModels, tokenFetch, type TokenModelEnv } from "../src/token-models";

const session = { principal: "f".repeat(64), expiresAt: Date.now() + 60_000 };
const profile = { type: "user", id: "user", name: "Person" } as const;
const regular = { type: "agent", id: "ordinary", name: "Private" } as const;
const status = {
  status: "active",
  id: crypto.randomUUID(),
  expiresAt: Date.now() + 60_000,
  chat: true,
  workspace: "My workspace",
  type: "personal",
  currency: "USD",
  budget: "finite",
  remaining: "9.000000",
  spent: "1.000000",
  wallet: "0.000000",
  resetAt: null,
};
const model = {
  id: "vendor/text",
  model_info: {
    context_window: 32768,
    max_tokens: 4096,
    input_modalities: ["text"],
    output_modalities: ["text"],
    inbound: [{ protocol: "openai", operation: "chat" }],
  },
};
function fixture() {
  const calls: Request[] = [];
  let state = { ...status };
  let fail = false;
  const env: TokenModelEnv = {
    PUBLIC_BASE_URL: "https://seek.example",
    CINASEEK_SERVICE_SECRET: crypto.randomUUID(),
    CINASEEK_INFERENCE_SECRET: crypto.randomUUID(),
    CINATOKEN_ADMIN: { fetch: async () => Response.json(state) },
    CINATOKEN_PROXY: {
      fetch: async (r) => {
        if (r.method === "GET")
          return Response.json({
            data: [
              model,
              { ...model, id: "nonchat", model_info: { ...model.model_info, inbound: [] } },
              model,
            ],
          });
        calls.push(r);
        if (fail) return new Response("private-error", { status: 503 });
        const operation = r.headers.get("authorization")!.split(".")[3];
        const chunks = [
          { delta: { role: "assistant", content: "Hello" }, finish_reason: null },
          {
            delta: {
              tool_calls: [
                {
                  index: 0,
                  id: "tool1",
                  type: "function",
                  function: { name: "lookup", arguments: '{"id":1}' },
                },
              ],
            },
            finish_reason: null,
          },
          { delta: {}, finish_reason: "tool_calls" },
        ].map(
          (choice) =>
            "data: " +
            JSON.stringify({
              id: "chatcmpl",
              object: "chat.completion.chunk",
              choices: [{ index: 0, ...choice }],
            }) +
            "\n\n",
        );
        return new Response(chunks.join("") + "data: [DONE]\n\n", {
          headers: { "content-type": "text/event-stream", "x-generation-id": "gen-" + operation },
        });
      },
    },
  };
  const list = () => chatModels(env, session, Promise.resolve([regular]));
  const read = vi.fn(async () => ({
    profile,
    quickModel: { provider: "google" as const, model: "m", apiToken: "unused" },
  }));
  const context = (id: string) => chatContext(env, session, id, read);
  return {
    env,
    calls,
    list,
    read,
    context,
    set: (change: Partial<typeof state>) => {
      state = { ...state, ...change };
    },
    fail: () => {
      fail = true;
    },
  };
}
describe("CinaToken interactive model", () => {
  it("never exposes a secret or selects a grant across relinking, expiry or revocation", async () => {
    const f = fixture();
    const list = await f.list();
    expect(list).toHaveLength(2);
    expect(list[0]).toEqual(regular);
    expect(list[1].id).toMatch(/^cinatoken:/);
    expect(JSON.stringify(list)).not.toContain(status.id);
    expect(JSON.stringify(list)).not.toContain(session.principal);
    f.set({ id: crypto.randomUUID() });
    await expect(f.context(list[1].id)).rejects.toThrow();
    f.set({ chat: false });
    expect(await f.list()).toEqual([regular]);
    expect(await chatModels(f.env, { ...session, expiresAt: 1 }, Promise.resolve([]))).toEqual([]);
    expect(await chatModels(f.env, undefined, Promise.resolve([]))).toEqual([]);
    expect(f.calls).toHaveLength(0);
  });
  it("rejects an image in chat history before any paid dispatch", async () => {
    const f = fixture();
    const ctx = await f.context((await f.list())[1].id);
    const send = tokenFetch(f.env, ctx.aiModel!.token!);
    await expect(send("https://cinatoken.invalid/v1/chat/completions", {
      method: "POST",
      body: JSON.stringify({
        model: model.id,
        stream: true,
        messages: [
          { role: "user", content: [{ type: "image_url", image_url: { url: "https://example.test" } }] },
          { role: "user", content: "continue" },
        ],
      }),
    })).rejects.toThrow("text-only");
    expect(f.calls).toHaveLength(0);
  });
  it("uses a separate generation for the tool follow-up on the same selected model", async () => {
    const f = fixture();
    const { config, token } = (await f.context((await f.list())[1].id)).aiModel!;
    const handle = getModel(f.env as Cloudflare.Env, config, profile, { token, metadata: { source: "chat" } });
    const question = { role: "user", content: "hello", timestamp: 1 } as const;
    const reply = await handle.stream(handle.model, { messages: [question] }).result();
    expect(reply.stopReason).toBe("toolUse");
    const firstId = handle.lastResponse?.tokenGenerationId;
    expect(firstId).toMatch(/^gen-/);
    const followUp = await handle.stream(handle.model, {
      messages: [
        question,
        reply,
        {
          role: "toolResult",
          toolCallId: "tool1",
          toolName: "lookup",
          content: [{ type: "text", text: "found" }],
          isError: false,
          timestamp: 2,
        },
      ],
    }).result();
    expect(followUp.errorMessage).toBeUndefined();
    expect(f.calls).toHaveLength(2);
    expect(handle.lastResponse?.tokenGenerationId).toMatch(/^gen-/);
    expect(handle.lastResponse?.tokenGenerationId).not.toBe(firstId);
    const body = await f.calls[1].json<{ messages: unknown[] }>();
    expect(body.messages.at(-1)).toMatchObject({ role: "tool", tool_call_id: "tool1", content: "found" });
  });
  it("honors cancellation before and during dispatch without retries", async () => {
    const f = fixture();
    const { config, token } = (await f.context((await f.list())[1].id)).aiModel!;
    const handle = getModel(f.env as Cloudflare.Env, config, profile, { token, metadata: { source: "chat" } });
    const send = (signal: AbortSignal) => handle.stream(
      handle.model,
      { messages: [{ role: "user", content: "stop", timestamp: 1 }] },
      { signal },
    ).result();
    const dispatch = vi.spyOn(f.env.CINATOKEN_PROXY!, "fetch");
    expect((await send(AbortSignal.abort())).stopReason).toBe("aborted");
    expect(dispatch).not.toHaveBeenCalled();
    const abort = new AbortController();
    dispatch.mockImplementationOnce(async () => {
      abort.abort();
      throw abort.signal.reason;
    });
    expect((await send(abort.signal)).stopReason).toBe("aborted");
    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(dispatch.mock.calls[0][0].signal.aborted).toBe(true);
    expect(handle.lastResponse?.tokenGenerationId).toBeUndefined();
  });
  it("streams pi text and tool calls directly, with no platform, client or BYOK credentials", async () => {
    const f = fixture();
    const selected = (await f.list())[1];
    const ctx = await f.context(selected.id);
    expect(ctx.quickModel).toBeUndefined();
    expect(f.read).toHaveBeenCalledWith(null);
    const { config, token } = ctx.aiModel!;
    const handle = getModel(f.env as Cloudflare.Env, config, profile, {
      token,
      metadata: { source: "chat" },
    });
    const badFetch = vi.fn(async () => new Response(null, { status: 500 }));
    const send = () =>
      handle
        .stream(
          handle.model,
          { messages: [{ role: "user", content: "hello", timestamp: 1 }] },
          { fetch: badFetch, headers: { Authorization: "client", "cf-aig-authorization": "byok" } },
        )
        .result();
    const result = await send();
    expect(result.errorMessage).toBeUndefined();
    expect(result.stopReason).toBe("toolUse");
    expect(result.content).toMatchObject([
      { type: "text", text: "Hello" },
      { type: "toolCall", name: "lookup", arguments: { id: 1 } },
    ]);
    expect(badFetch).not.toHaveBeenCalled();
    expect(f.calls).toHaveLength(1);
    const req = f.calls[0];
    expect(req.url).toBe("https://api.token.cinaseek.si/v1/chat/completions");
    const proof = req.headers.get("authorization")!;
    expect(proof).toMatch(/^Bearer csk1\./);
    expect(proof).not.toContain(f.env.CINASEEK_INFERENCE_SECRET!);
    expect(req.headers.get("cf-aig-authorization")).toBeNull();
    expect(await req.json()).toMatchObject({
      model: model.id,
      stream: true,
      max_tokens: 4096,
      stream_options: { include_usage: true },
    });
    expect(handle.lastResponse?.tokenGenerationId).toBe("gen-" + proof.split(".")[3]);
    f.fail();
    const failure = await send();
    expect(failure.stopReason).toBe("error");
    expect(failure.errorMessage).not.toContain("private-error");
    expect(f.calls).toHaveLength(2);
    expect(handle.lastResponse?.tokenGenerationId).toBeUndefined();
    const fetcher = tokenFetch(f.env, token!);
    await expect(fetcher("https://other.example")).rejects.toThrow("Unexpected");
    await expect(fetcher("https://other.example")).rejects.toThrow("retry");
  });
});

it("never falls back to a live transport on partial or mixed staging configuration", async () => {
  const f = fixture();
  f.env.CINATOKEN_STAGING = "true";
  const send = vi.spyOn(f.env.CINATOKEN_PROXY!, "fetch");
  const read = vi.spyOn(f.env.CINATOKEN_ADMIN!, "fetch");
  expect(await f.list()).toHaveLength(2);
  expect(send.mock.calls[0][0].url).toBe("https://cinatoken-proxy.invalid/v1/models");
  expect(read.mock.calls[0][0].url).toBe("https://cinatoken-admin.invalid/api/integrations/cinaseek/v1");
  f.env.CINATOKEN_PROXY_HTTPS = "https://api.token.cinaseek.si";
  expect(await f.list()).toEqual([regular]);
  delete f.env.CINATOKEN_PROXY;
  expect(await f.list()).toEqual([regular]);
  expect(send).toHaveBeenCalledTimes(1);
  expect(read).toHaveBeenCalledTimes(1);
});
