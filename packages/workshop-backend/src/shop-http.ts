import { isBuyerAction, type BuyerAction, type BuyerPrincipal } from "@gadgets/workshop-shared/shop-buyer";
import { serveBuyer } from "./shop-buyer.js";
import type { JWTPayload } from "jose";
import {
  isProductQuery, readShopCategories, readShopPage, readShopProduct, SHOP_API, type ProductQuery, type ShopBinding,
} from "@gadgets/workshop-shared/shop";
import { getCfAccessConfig, getCfAccessIdentity, verifyCfAccessJwt, type CfAccessEnv } from "./access.js";

/** Optional service contract. A deployment without this binding has no Shop API. */
export type ShopEnv = CfAccessEnv & {
  PUBLIC_BASE_URL?: string;
  SHOP_STORE_ORIGIN?: string;
  SHOP_BUYER?: ShopBinding;
};

type ReadAdmission = (email: string, image: boolean) => Promise<200 | 403 | 429>;
type Verifier = (request: Request, env: CfAccessEnv) => Promise<JWTPayload | null>;

const headers = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
  "Cross-Origin-Resource-Policy": "same-origin",
};

function error(status: number) {
  return Response.json({ error: status }, {
    status, headers: { ...headers, ...(status === 405 ? { Allow: "GET" } : {}) },
  });
}

function positive(raw: string, max = 2147483647) {
  return /^[1-9]\d{0,9}$/.test(raw) && Number(raw) <= max ? Number(raw) : 0;
}

function filters(params: URLSearchParams): ProductQuery | null {
  for (const key of params.keys()) {
    if (params.getAll(key).length !== 1) return null;
  }
  const query = Object.fromEntries(params);
  const input = { ...query, page: positive(params.get("page") ?? "1"),
    ...(params.has("category") && { category: positive(params.get("category")!) }) };
  if (!isProductQuery(input)) return null;
  return { ...input, ...(input.q && { q: input.q.trim() }) };
}

async function cover(response: Response | null) {
  if (!response) return error(404);
  const type = response.headers.get("Content-Type") ?? "";
  const size = Number(response.headers.get("Content-Length"));
  if (response.status !== 200 || !response.body || !/^image\/(jpeg|png|gif|webp)$/.test(type) ||
      !Number.isSafeInteger(size) || size < 1 || size > 8 * 1024 * 1024) {
    await response.body?.cancel();
    return error(502);
  }
  return new Response(response.body, {
    headers: { ...headers, "Content-Type": type, "Content-Security-Policy": "default-src 'none'; sandbox" },
  });
}

/** Serve only authenticated, same-origin Shop requests. Never forward a request or JWT. */
export async function handleShopRequest(request: Request, env: ShopEnv, admit: ReadAdmission,
    verify: Verifier = verifyCfAccessJwt): Promise<Response> {
  const shop = env.SHOP_BUYER;
  if (!shop) return error(404);
  const url = new URL(request.url);
  if (!url.pathname.startsWith(SHOP_API + "/")) return error(404);
  const path = url.pathname.slice(SHOP_API.length);
  const categories = path === "/categories";
  const products = path === "/products";
  const match = /^\/products\/([1-9]\d{0,9})(\/image)?$/.exec(path);
  const id = match && positive(match[1]);
  const buyer = /^\/buyer\/([a-zA-Z]+)$/.exec(path)?.[1];
  if (!categories && !products && !id &&
      !(buyer && isBuyerAction(buyer) && env.SHOP_STORE_ORIGIN && shop.buyer)) return error(404);
  if (!buyer && request.method !== "GET") return error(405);
  if (url.origin !== env.PUBLIC_BASE_URL ||
      (request.headers.get("origin") ?? url.origin) !== url.origin ||
      (request.headers.get("sec-fetch-site") ?? "same-origin") !== "same-origin") return error(403);
  if (url.search.length > 2048 || (!products && url.search)) return error(400);
  const query = filters(url.searchParams);
  if (!query) return error(400);
  try {
    const config = getCfAccessConfig(env);
    if (!config) return error(404);
    const payload = await verify(request, env);
    const identity = payload && getCfAccessIdentity(payload);
    if (!identity) return error(401);
    const admission = await admit(identity.email, !!match?.[2]);
    if (admission !== 200) return error(admission);
    if (buyer && isBuyerAction(buyer) && env.SHOP_STORE_ORIGIN && shop.buyer) {
      let deadline: ReturnType<typeof setTimeout> | undefined;
      try {
        const invoke = (actor: BuyerPrincipal, action: BuyerAction, body: unknown) => shop.buyer!(actor, action, body);
        return await Promise.race([
          serveBuyer(request, buyer, config, identity, env.SHOP_STORE_ORIGIN, headers, invoke),
          new Promise<Response>(resolve => { deadline = setTimeout(() => resolve(error(504)), 20_000); }),
        ]);
      } finally {
        clearTimeout(deadline);
      }
    }
  } catch {
    return error(503);
  }

  // Keep the deadline local. The Shop transaction also bounds SQL and lock waits.
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const read = async () => {
      if (categories) return Response.json(readShopCategories(await shop.categories()), { headers });
      if (products) return Response.json(readShopPage(await shop.products(query)), { headers });
      if (!id) return error(404);
      if (match?.[2]) return cover(await shop.image(id));
      const raw = await shop.product(id);
      return raw === null ? error(404) : Response.json(readShopProduct(raw, id), { headers });
    };
    return await Promise.race([read(), new Promise<Response>(resolve => {
      timer = setTimeout(() => resolve(error(504)), 10_000);
    })]);
  } catch {
    return error(502);
  } finally {
    clearTimeout(timer);
  }
}
