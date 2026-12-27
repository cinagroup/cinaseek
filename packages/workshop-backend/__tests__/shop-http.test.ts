import { describe, expect, it, vi } from "vitest";
import { env as workers } from "cloudflare:workers";
import type { UserDurableObject } from "../src/user.js";
import { runInDurableObject } from "cloudflare:test";

declare module "cloudflare:workers" {
  interface ProvidedEnv { TEST_USER: DurableObjectNamespace<UserDurableObject>; }
}
import { handleShopRequest, type ShopEnv } from "../src/shop-http.js";

const base = "https://seek.test";
const card = { id: 1, name: "毛巾", price: "19.95", hasImage: true, inStock: true };
const access = { CF_ACCESS_ISS: "https://team.cloudflareaccess.com", CF_ACCESS_AUD: "workshop-audience" };
const identity = { type: "app", email: "Alice@Example.com", sub: "123" };
const req = (path: string, init?: RequestInit) => new Request(`${base}/api/shop/v1/${path}`, init);
function fixture() {
  const service = {
    products: vi.fn(async () => ({ items: [{ ...card, cost: "1.00", vipPrice: "4.00" }], total: 1, uid: 11 })),
    categories: vi.fn(async () => [{ id: 1, name: "家用", depth: 0, secret: true }]),
    product: vi.fn(async () => ({ ...card, description: "", variants: [
      { key: "sku1", label: "蓝色", inStock: true, price: "10.50", stock: 5 },
    ], uid: 11 })),
    image: vi.fn(async () => new Response("abc", { headers: {
      "content-length": "3", "content-type": "image/png", "set-cookie": "secret", etag: "private",
    } })),
  };
  const env: ShopEnv = { PUBLIC_BASE_URL: base, SHOP_BUYER: service, ...access };
  const admit = vi.fn(async () => 200 as const);
  const verify = vi.fn(async () => identity);
  const read = (request: Request) => handleShopRequest(request, env, admit, verify);
  return { service, env, admit, verify, read };
}

describe("Private Shop HTTP boundary", () => {
  it("keeps reads from creating an account, respects onboarding and isolates the read budgets", async () => {
    const email = "shop-user@example.com";
    const user = workers.TEST_USER.getByName(email);
    expect(await user.admitShopRead(false)).toBe(403);
    expect(await user.authenticateFromCfAccess(email, true)).toBe(true);
    expect(await user.admitShopRead(false)).toBe(403);
    await user.completeOnboarding();
    await runInDurableObject(user, async (object: UserDurableObject) => {
      for (let i = 0; i < 60; i++) expect(await object.admitShopRead(false)).toBe(200);
      expect(await object.admitShopRead(false)).toBe(429);
      expect(await object.admitShopRead(true)).toBe(200);
    });
    expect(await workers.TEST_USER.getByName("other@example.com").admitShopRead(true)).toBe(403);
  }, 20_000);

  it("closes unconfigured instances and checks existing account admission per request", async () => {
    const { env, service, admit, verify, read } = fixture();
    const request = req("products");
    expect((await handleShopRequest(request, { ...env, SHOP_BUYER: undefined }, admit, verify)).status).toBe(404);
    expect((await handleShopRequest(request, { ...env, CF_ACCESS_AUD: "" }, admit, verify)).status).toBe(503);
    expect((await handleShopRequest(request, env, admit, async () => null)).status).toBe(401);
    expect((await handleShopRequest(request, env, admit, async () => ({ ...identity, sub: "" }))).status).toBe(401);
    expect((await handleShopRequest(request, env, async () => 403, verify)).status).toBe(403);
    expect((await handleShopRequest(request, env, async () => 429, verify)).status).toBe(429);
    expect(service.products).not.toHaveBeenCalled();
    expect((await read(request)).status).toBe(200);
    expect(admit).toHaveBeenCalledWith("alice@example.com", false);
  });

  it("rejects alternate origins, actions, duplicate or malformed selectors before binding calls", async () => {
    const { read, verify } = fixture();
    for (const path of ["orders", "products/01", "products/2147483648", "products/1/variants", "products/1/image/"]) {
      expect((await read(req(path))).status).toBe(404);
    }
    for (const query of ["uid=11", "page=1&page=2", "page=1001", "page=0", "category=02", "q=%00", "sort=cost"]) {
      expect((await read(req(`products?${query}`))).status).toBe(400);
    }
    expect((await read(req("products/1/image?url=x"))).status).toBe(400);
    expect((await read(req("products", { method: "POST" }))).status).toBe(405);
    expect((await read(req("products", { headers: { origin: "https://other.example" } }))).status).toBe(403);
    expect((await read(req("categories", { headers: { "sec-fetch-site": "cross-site" } }))).status).toBe(403);
    expect((await read(new Request("https://other.example/api/shop/v1/products"))).status).toBe(403);
    expect(verify).not.toHaveBeenCalled();
  });

  it("projects fields twice, carries no identity, headers, cookies or arbitrary upstream paths", async () => {
    const { read, service, admit } = fixture();
    const page = await read(req("products?page=2&q=%E5%B7%BE&category=1&sort=asc", { headers: { cookie: "x=y" } }));
    expect(service.products).toHaveBeenCalledWith({ page: 2, q: "巾", category: 1, sort: "asc" });
    expect(await page.json()).toEqual({ items: [card], total: 1 });
    expect(page.headers.get("cache-control")).toContain("no-store");
    expect(await (await read(req("categories"))).json()).toEqual([{ id: 1, name: "家用", depth: 0 }]);
    expect(await (await read(req("products/1"))).json()).toEqual({ ...card, description: "", variants: [
      { key: "sku1", label: "蓝色", inStock: true, price: "10.50" },
    ] });
    const cover = await read(req("products/1/image"));
    expect(admit).toHaveBeenLastCalledWith("alice@example.com", true);
    expect(service.image).toHaveBeenCalledWith(1);
    expect(cover.headers.get("set-cookie")).toBeNull();
    expect(cover.headers.get("etag")).toBeNull();
    expect(cover.headers.get("content-type")).toBe("image/png");
    expect(new Uint8Array(await cover.arrayBuffer())).toEqual(new Uint8Array([97, 98, 99]));
  });

  it("fails closed on mismatches, malformed data and upstream exceptions", async () => {
    const { read, service, env } = fixture();
    expect((await read(req("products/2"))).status).toBe(502);
    service.image.mockResolvedValueOnce(new Response("<html>", { headers: { "content-type": "text/html" } }));
    expect((await read(req("products/1/image"))).status).toBe(502);
    service.products.mockRejectedValueOnce(Error("secret"));
    const failure = await read(req("products"));
    expect(failure.status).toBe(502);
    expect(await failure.text()).not.toContain("secret");
    env.SHOP_BUYER!.product = async () => null;
    expect((await read(req("products/2"))).status).toBe(404);
    env.SHOP_BUYER!.products = async () => ({ items: [{ ...card, price: "NaN" }], total: 1 });
    expect((await read(req("products"))).status).toBe(502);
  });
});

describe("private buyer operations", () => {
  const store = "https://store.test";
  const grant = { store, link: null, request: null, secret: "private", features: {
    connect: true, cart: true, orders: true, checkout: true, payment: true, refunds: true,
  } };
  const make = () => {
    const buyer = vi.fn(async (_actor: unknown, action: string, _args: unknown): Promise<unknown> =>
      ({ data: action === "account" ? grant : { id: 1, quantity: 2, secret: "private" } }));
    const env: ShopEnv = { ...fixture().env, SHOP_STORE_ORIGIN: store, SHOP_BUYER: { ...fixture().service, buyer } };
    const request = (action: string, csrf = "", body = "{}", origin = base, assertion = "token-a") => handleShopRequest(
      req("buyer/" + action, { method: action === "account" ? "GET" : "POST",
        ...(action !== "account" && { body }), headers: { origin, "cf-access-jwt-assertion": assertion,
          "x-shop-csrf": csrf, "content-type": "application/json" } }), env, async () => 200, async () => identity);
    return { buyer, request, env };
  };
  it("binds each request to the current session and drops private fields in both directions", async () => {
    const { buyer, request } = make();
    const result = await request("account");
    const json = await result.json<{ csrf: string }>();
    expect(result.headers.get("cache-control")).toContain("no-store");
    expect(JSON.stringify(json)).not.toContain("private");
    expect(json.csrf).toHaveLength(64);
    expect(buyer.mock.calls[0][0]).toEqual({ principal: expect.stringMatching(/^[0-9a-f]{64}$/), hint: "a***@example.com" });
    expect(JSON.stringify(buyer.mock.calls)).not.toContain("token-a");
    expect((await request("add")).status).toBe(403);
    expect((await request("add", json.csrf, "{}", base, "token-b")).status).toBe(403);
    expect((await request("add", json.csrf, "{}", store)).status).toBe(403);
    expect((await request("add", json.csrf, "[]")).status).toBe(400);
    expect((await request("add", json.csrf, JSON.stringify({ note: "a".repeat(16384) }))).status).toBe(400);
    expect((await request("unknown", json.csrf)).status).toBe(404);
    const add = { version: crypto.randomUUID(), operationId: crypto.randomUUID(), productId: 1, sku: "sku", quantity: 2 };
    for (const bad of [{}, { ...add, uid: 12 }, { ...add, sku: "" }, { ...add, quantity: 0 }, { ...add, operationId: null }]) {
      expect((await request("add", json.csrf, JSON.stringify(bad))).status).toBe(400);
    }
    expect(buyer).toHaveBeenCalledTimes(1);
    expect(await (await request("add", json.csrf, JSON.stringify(add))).json()).toEqual({ data: { id: 1, quantity: 2 } });
  });
  it("fails closed for disabled buyers, mismatched store origins and untrusted responses", async () => {
    const { buyer, request, env } = make();
    env.SHOP_STORE_ORIGIN = undefined;
    expect((await request("account")).status).toBe(404);
    env.SHOP_STORE_ORIGIN = "https://other.test";
    expect((await request("account")).status).toBe(502);
    buyer.mockResolvedValueOnce({ error: "raw error" });
    expect(await (await request("account")).text()).not.toContain("raw error");
  });
});
