// Buyer responses cross two trust boundaries. Decode and project them at each hop.
type Decoder<T> = (value: unknown) => T;

function invalid(): never {
  throw new Error("Invalid Shop response");
}
function record(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return invalid();
  return value as Record<string, unknown>;
}
function object<T extends Record<string, Decoder<unknown>>>(shape: T) {
  return (value: unknown) => {
    const row = record(value);
    return Object.fromEntries(Object.entries(shape).map(([key, read]) => [key, read(row[key])])) as
      { [K in keyof T]: ReturnType<T[K]> };
  };
}
const nullable = <T>(read: Decoder<T>) => (raw: unknown) => raw === null ? null : read(raw);
const array = <T>(read: Decoder<T>, max = 200) => (raw: unknown) =>
  Array.isArray(raw) && raw.length <= max ? raw.map(read) : invalid();
const text = (v: unknown) =>
  // eslint-disable-next-line no-control-regex -- permit tabs and newlines, reject other control bytes.
  typeof v === "string" && v.length <= 2048 && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(v) ? v : invalid();
const matches = (pattern: RegExp) => (v: unknown) => pattern.test(text(v)) ? text(v) : invalid();
const flag = (v: unknown) => typeof v === "boolean" ? v : invalid();
const integer = (v: unknown) => typeof v === "number" && Number.isSafeInteger(v) ? v : invalid();
const id = (v: unknown) => integer(v) > 0 ? integer(v) : invalid();
const ref = matches(/^[A-Za-z0-9_-]{1,64}$/);
const uuid = matches(/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/);
const price = matches(/^(0|[1-9]\d{0,9})\.\d{2}$/);
const origin = (v: unknown) => {
  const value = text(v);
  if (!value.startsWith("https://") || new URL(value).origin !== value) return invalid();
  return value;
};
const account = object({
  store: origin,
  features: object({ connect: flag, cart: flag, orders: flag, checkout: flag, refunds: flag, payment: flag }),
  link: nullable(object({ version: uuid, valid: flag, hint: text })),
  request: nullable(object({ id: uuid, state: matches(/^(pending|accepted|declined)$/), expires: id, hint: text })),
});
const done = object({ done: flag });
const quantity = object({ id, quantity: integer });
const line = object({ id, productId: id, quantity: id, valid: flag, name: text, sku: text, price, total: price });
const choices = object({ items: array(object({ id, label: text }), 50) });
const order = { ref, amount: price, quantity: integer, paid: flag, created: integer, status: integer, refundStatus: integer };
const refund = { id, ref, order: ref, amount: price, created: integer, status: integer, cancelled: flag };
const receipts = {
  add: quantity, quantity, remove: quantity, create: object({ ref }), pay: object({ ref, paid: flag }),
  applyRefund: object({ id }), cancelRefund: object({ id }),
};
const receipt = nullable((value: unknown) => {
  const row = record(value);
  const action = text(row.action);
  if (!Object.hasOwn(receipts, action)) return invalid();
  return { action, result: receipts[action as keyof typeof receipts](row.result) };
});

/** Only these operations may cross the private Shop binding. Extra fields are discarded. */
export const buyerResults = {
  account, connect: object({ id: uuid, code: matches(/^[A-HJ-NP-Z2-9]{12}$/), expires: id }),
  confirmLink: done, cancelLink: done, disconnect: done, receipt, ...receipts,
  cart: object({ items: array(line, 1000), other: flag }), addresses: choices, coupons: choices,
  quote: object({ id: uuid, expires: id, items: array(line, 50), subtotal: price, savings: price, first: price,
    shipping: price, coupon: price, deduction: price, points: integer, amount: price }),
  orders: object({ items: array(object(order), 15) }),
  detail: object({ ...order, tracking: flag, refundable: flag, parts: array(object(order)),
    items: array(object({ id: integer, name: text, sku: v => v === undefined ? "" : text(v), quantity: id, available: integer })) }),
  cashier: object({ ref, amount: price, payable: flag, paid: flag, expires: integer }),
  refunds: object({ items: array(object(refund), 50), more: flag }),
  refund: object({ ...refund, reason: text, tracking: flag, cancel: flag }),
  tracking: object({ items: array(object({ ref, carrier: text, number: text, status: text,
    events: array(object({ time: text, content: text }), 500) }), 50) }),
};

/** Supported routes, including read operations with private request bodies. */
export type BuyerAction = keyof typeof buyerResults;
/** Projected response associated with one buyer operation. */
export type BuyerResult<A extends BuyerAction> = ReturnType<(typeof buyerResults)[A]>;
/** Browser and server only accept an exact route from the contract. */
export function isBuyerAction(value: string): value is BuyerAction {
  return Object.hasOwn(buyerResults, value);
}
/** Business mutations whose receipts can be recovered without resubmission. */
export function hasBuyerReceipt(value: BuyerAction) {
  return Object.hasOwn(receipts, value);
}

/** An opaque Access subject with a masked label for the pairing confirmation. */
export type BuyerPrincipal = { principal: string; hint: string };

/** Business errors safe to expose to this client. Other failures stay private. */
export const buyerErrors = [
  "BAD_INPUT", "DISABLED", "CLOSED", "SHOP_LINK_REQUIRED", "SHOP_LINK_REVOKED",
  "LINK_CONFLICT", "LINK_EXPIRED", "LIMITED", "NOT_FOUND", "CART_CHANGED", "ITEM_UNAVAILABLE",
  "QUOTE_CHANGED", "PAYMENT_CHANGED", "USE_STORE", "OPERATION_CONFLICT",
] as const;

/** Error reported by the store, distinct from local transport and session failures. */
export type BuyerFailure = typeof buyerErrors[number];

const positive = (max = 2_147_483_647) => (value: unknown) => id(value) <= max ? value : invalid();
const key = positive();
const count = positive(32767);
const linked = { version: uuid };
const mutation = { ...linked, operationId: uuid };
const selected = {
  ...linked, addressId: key, couponId: (value: unknown) => value === 0 ? value : key(value), useIntegral: flag,
  cartIds: (values: unknown) => {
    const ids = array(key, 50)(values);
    if (!ids.length || new Set(ids).size !== ids.length) invalid();
  },
};

function exact(shape: Record<string, Decoder<unknown>>) {
  return (raw: unknown) => {
    const row = record(raw);
    if (Object.keys(row).some(field => !Object.hasOwn(shape, field))) invalid();
    for (const [field, read] of Object.entries(shape)) read(row[field]);
    return row;
  };
}

const inputs = {
  account: {}, connect: {}, confirmLink: { id: uuid }, cancelLink: { id: uuid }, disconnect: linked,
  receipt: mutation, cart: linked, addresses: linked, quote: selected, coupons: selected,
  add: { ...mutation, productId: key, sku: matches(/^[A-Za-z0-9_-]{1,8}$/), quantity: count,
    buyNow: (v: unknown) => v === undefined ? undefined : flag(v) },
  quantity: { ...mutation, id: key, expected: count, quantity: count },
  remove: { ...mutation, id: key, expected: count },
  create: { ...mutation, quoteId: uuid }, cashier: { ...linked, ref }, pay: { ...mutation, ref, amount: price },
  orders: { ...linked, page: positive(1000) }, detail: { ...linked, ref },
  tracking: { ...linked, ref, reverse: flag }, refunds: linked, refund: { ...linked, id: key },
  cancelRefund: { ...mutation, id: key },
  applyRefund: { ...mutation, ref, mode: positive(2),
    reason: (v: unknown) => text(v).trim() && text(v).length <= 255 ? v : invalid(),
    items: (values: unknown) => {
      const rows = array(exact({ id: key, quantity: count }), 50)(values);
      if (!rows.length || new Set(rows.map(row => row.id)).size !== rows.length) invalid();
    },
  },
} satisfies Record<BuyerAction, Record<string, Decoder<unknown>>>;

/** Reject unknown or missing fields before RPC and again at the store, without rewriting idempotency inputs. */
export function validBuyerInput(action: BuyerAction, value: unknown): value is Record<string, unknown> {
  try {
    exact(inputs[action])(value);
    return true;
  } catch {
    return false;
  }
}
