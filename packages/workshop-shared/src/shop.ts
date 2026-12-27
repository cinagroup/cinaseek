/** Validated retail list filters, with a one-based page and optional store category. */
export type ProductQuery = { page: number; q?: string; category?: number; sort?: "asc" | "desc" };
/** Number of items per page returned by SeekBuyer. */
export const SHOP_PAGE_SIZE = 12;
/** Largest page permitted by both the browser and the service binding. */
export const SHOP_MAX_PAGE = 1_000;

function invalid(): never {
  throw new Error("Invalid shop data");
}

function record(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return invalid();
  return value as Record<string, unknown>;
}

function list(value: unknown, limit: number) {
  if (!Array.isArray(value) || value.length > limit) return invalid();
  return value as unknown[];
}

function integer(value: unknown, min = 1, max = 2_147_483_647) {
  return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max ? value : invalid();
}

function text(value: unknown, max: number, allowEmpty = false) {
  if (typeof value !== "string" || (!allowEmpty && !value.trim()) ||
      [...value].length > max || /\p{Cc}/u.test(value)) return invalid();
  return value;
}

function retail(value: Record<string, unknown>) {
  if (typeof value.price !== "string" || !/^(0|[1-9]\d{0,9})\.\d{2}$/.test(value.price) ||
      typeof value.inStock !== "boolean") return invalid();
  return { price: value.price, inStock: value.inStock };
}

function card(raw: unknown) {
  const row = record(raw);
  if (typeof row.hasImage !== "boolean") return invalid();
  return { id: integer(row.id), name: text(row.name, 512), hasImage: row.hasImage, ...retail(row) };
}

/** Restrict responses to the fields displayed by the ordinary catalog. */
export function readShopPage(raw: unknown) {
  const page = record(raw);
  const items = list(page.items, SHOP_PAGE_SIZE).map(card);
  const total = integer(page.total, items.length);
  if (new Set(items.map(item => item.id)).size !== items.length) return invalid();
  return { items, total };
}

/** Check the requested id and unique variant keys before exposing a product. */
export function readShopProduct(raw: unknown, id: number) {
  const row = record(raw);
  const product = card(row);
  if (product.id !== id) return invalid();
  const variants = list(row.variants, 500).map(rawVariant => {
    const variant = record(rawVariant);
    return { key: text(variant.key, 8), label: text(variant.label, 512), ...retail(variant) };
  });
  if (new Set(variants.map(variant => variant.key)).size !== variants.length) return invalid();
  return { ...product, description: text(row.description, 2048, true), variants };
}

/** Categories are a preorder list with at most three levels. */
export function readShopCategories(raw: unknown) {
  const categories = list(raw, 3000).map(value => {
    const row = record(value);
    return { id: integer(row.id), name: text(row.name, 100), depth: integer(row.depth, 0, 2) };
  });
  if (new Set(categories.map(row => row.id)).size !== categories.length) return invalid();
  return categories;
}

/** Public HTTP route prefix for this version of the same-origin adapter. */
export const SHOP_API = "/api/shop/v1";

/** Only the reviewed binding methods cross repositories. Decode returned data before use. */
export type ShopBinding = {
  /** Fetch the visible category tree. */
  categories(): Promise<unknown>;
  /** List ordinary retail products only. */
  products(query: ProductQuery): Promise<unknown>;
  /** Return one visible product, or null. */
  product(id: number): Promise<unknown>;
  /** Resolve the cover through a product id, never an arbitrary URL. */
  image(id: number): Promise<Response | null>;
  /** A catalog-only provider may omit the private buyer method. */
  buyer?(actor: import("./shop-buyer.js").BuyerPrincipal, action: import("./shop-buyer.js").BuyerAction,
    body: unknown): Promise<unknown>;
};

/** Strict common filter contract used at both ends of the binding. */
export function isProductQuery(value: unknown): value is ProductQuery {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const { page, q, category, sort } = record(value);
  return Object.keys(value).every(key => ["page", "q", "category", "sort"].includes(key)) &&
    typeof page === "number" && Number.isInteger(page) && page >= 1 && page <= SHOP_MAX_PAGE &&
    (category === undefined || (typeof category === "number" && Number.isInteger(category) &&
      category > 0 && category <= 2_147_483_647)) &&
    (q === undefined || (typeof q === "string" && q.length <= 100 && !!q.trim() && !/\p{Cc}/u.test(q))) &&
    (sort === undefined || sort === "asc" || sort === "desc");
}
