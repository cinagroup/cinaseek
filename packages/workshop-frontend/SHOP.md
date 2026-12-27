# Shop

Shop is an optional CinaSeek sidebar section. Enable the smallest set of features needed for each instance. The independent store remains available for checkout, payment, order management, customer service and advanced flows.

| Build | Access guest | Signed-in user after onboarding |
| --- | --- | --- |
| Default production | No Shop entry or bundled catalog | Same |
| Guides | `/shop`, `/shop/guides`, `/shop/services`, guide and project details | Same |
| Guides and catalog | Same guides, sign-in before retail | Adds `/shop/products` and `/shop/products/$id` |
| Buyer enabled | Same guides | Adds `/shop/account` and prompts for explicit pairing before private data. The provider controls cart, checkout, orders and refunds. |

Password-mode instances retain their existing login rules. Product and buyer features require Cloudflare Access. A guide classification number is a search term. Only the live catalog provides purchasable product IDs. The public catalog is available in Simplified Chinese, Traditional Chinese and English. The live store supplies product names, variant names, user-entered text and order information in the original language. Shop uses the app’s light, dark and system settings.

## Local preview

From this package, with workspace dependencies installed, run the following command. Use the shared serial wrapper for builds and tests in the cinagroup workspace.

```sh
VITE_CF_ACCESS_MODE=true VITE_SHOP_ENABLED=true ./node_modules/.bin/vite --host 127.0.0.1
```

Open [the local overview](http://127.0.0.1:3000/shop?lang=zh-CN). Use `?lang=en` or `?lang=zh-TW` to preview a language. Choose a language from the app menu to save it on this device. Vite enables guides by default in development. Set `VITE_SHOP_ENABLED=false` to test a disabled build. The public shell can display guides without a backend. Login and session checks need the existing backend at `VITE_BACKEND_HOST`, which defaults to `localhost:8787`.

Set `VITE_SHOP_PRODUCTS_ENABLED=true` for the retail catalog, then `VITE_SHOP_BUYER_ENABLED=true` for buyer navigation. These flags only affect the app. The backend requires the matching HTTPS origin, verified Access identity and service binding. Leave `VITE_SHOP_STORE_LINKS` off in local and staging builds. The separate store and service links remain available. The isolated browser test in `cinashop/workers-ts/scripts/verify-seek-local.sh` uses test identities, a temporary PostgreSQL database, the two built frontends and a simulated service binding. See the acceptance notes in the CinaShop checkout.

The isolated run renders each guide in all three languages at 320 pixels and checks text, images and links against the pinned release. It exercises the guest, unpaired and paired flows in light, dark and system mode at 375 and 1366 pixels. The local test buyer places one order in each language, pays from a test balance and withdraws a refund request. The English cart flow tests quote renewal and receipt recovery after a lost payment response. Both Chinese flows use Buy now. The test checks the final order count and balance. The original store remains reachable through separate links. The test does not contact it.

## Configure one instance

The [deployment script](../../scripts/deploy-cloudflare.mjs) selects the target by exact domain. Use these settings in the environment for that instance only.

1. Set `CINASEEK_SHOP_DOMAIN` to the instance hostname, for example `seek.example.org`. Omit protocol, path and wildcards. Leave the other two settings unset for guides only. Keep public guides and `/shop-content/*` reachable under the same policy as the public home page.
2. For retail, provision a dedicated CinaShop Worker in the same Cloudflare account with the named `SeekBuyer` entrypoint. Set its `SEEK_SHOP_ORIGIN` to the exact HTTPS origin of the instance. Keep the existing `--access-issuer` and `--access-audience`. Set `CINASEEK_SHOP_SERVICE` to its Worker name, for example `cinashop-api-stage`. Verify that the generated backend has `SHOP_BUYER` with `props.sharingDomain` equal to `PUBLIC_BASE_URL`. Only the exact Worker name `cinashop-api` enables per-item links at `shop.cinaseek.si`. Verify the catalog before using it.
3. Before allowing buyer operations, provision the separate `cinaseek_shop` schema from `cinashop/workers-ts/migrations/seek-buyer/001_install.sql` on an isolated store database and grant only the required runtime permissions. Configure the store’s existing session, key, database, KV and order services. Set `SEEK_STORE_ORIGIN` on the store Worker and `CINASEEK_SHOP_STORE_ORIGIN` on the deployment script to the same distinct HTTPS store origin without a trailing slash. Confirm the store serves `/user/seek-link`. Start with `SEEK_SHOP_FEATURES=off`. Enable `link`, `cart` and `orders` incrementally. The ordinary checkout requires `cart,orders,refunds,balance,checkout`. Keep test and production data and credentials separate.
4. Check one target and one non-target. Only the target should publish the guide package and optional binding. Exercise sign-in return, pairing, revocation, stock changes, price confirmation and receipt recovery before admitting users. The independent store owns payment callbacks, fulfillment and conversations.

The [HTTP handler](../workshop-backend/src/shop-http.ts) checks origin, Access identity, account status and request limits. It exposes `categories`, `products`, `products/:id` and `products/:id/image` under `/api/shop/v1/`. The [buyer handler](../workshop-backend/src/shop-buyer.ts) serves `GET buyer/account` and explicit `POST buyer/<action>` requests with session-bound CSRF checks. Keep [catalog fields](../workshop-shared/src/shop.ts) and [buyer fields](../workshop-shared/src/shop-buyer.ts) aligned with the provider tests. Never forward caller-supplied buyer IDs or store credentials. On an uncertain write, look up its receipt and reconcile the result before starting another write.

## Ownership and release process

CinaShop owns live products, SKUs, inventory, pricing, checkout, buyer links, payments, refunds and receipts. It also owns the three guide languages under `view/pc-ts/guide-content`, category definitions and illustrations. Edit a guide once there, regenerate the standalone catalog and export the reviewed release. Keep merchant text and customer input intact. Each app owns the translations for its own buttons and navigation.

CinaSeek owns the Shop routes, its same-origin adapter and the [versioned contract](../workshop-shared/shop-contract.json). The [catalog](../workshop-shared/src/shop.ts) and [buyer](../workshop-shared/src/shop-buyer.ts) modules must remain dependency-free. Increment the contract version for any change to these files. The provider pins their reviewed bytes and SHA-256 checksums with `node workers-ts/scripts/seek-contract.mjs --pin /path/to/workshop-shared` from the CinaShop checkout. That input can be a handoff directory containing only `shop-contract.json` and both files under `src/`. Roll out compatible provider support first. Keep old operations until all consumers have moved. Publish incompatible changes under a separate major entrypoint and HTTP prefix.

### Update guides

Run these maintenance commands with Node 24 from the CinaSeek root. Use an exported release directory with a reviewed [manifest](shop-content/manifest.json). Check source commit, working tree status, counts, effective date and the release identifier before promotion.

```sh
node scripts/shop-content.mjs --import /path/to/reviewed-release
node scripts/shop-content.mjs --check /path/to/reviewed-release
node --test scripts/shop-content.test.js
```

Review and commit the entire `packages/workshop-frontend/shop-content/` snapshot. Avoid editing the generated [English](shop-content/locales/en.json) and [Traditional Chinese](shop-content/locales/zh-TW.json) copies here. Run `node scripts/shop-content.mjs --check` without a directory to verify the pin offline. The [importer](../../scripts/shop-content.mjs) and [bundler](shopContent.ts) use the same [validator](shopRelease.ts). The release covers all files including translations. The source revision anchors the translations to their original text and images. Locale assets have their own content hashes, so correcting one translation leaves unrelated URLs stable. No other checkout is needed for normal builds.

### Rollback

To stop new transactions, restrict `SEEK_SHOP_FEATURES` to `orders`. Keep access to receipts and reconcile pending writes and payments. Disable buyer access by removing `CINASEEK_SHOP_STORE_ORIGIN` and redeploying both app and backend. Also remove `CINASEEK_SHOP_SERVICE` for guides only. With no binding, verify `/api/shop/v1/products` returns 404. Remove `CINASEEK_SHOP_DOMAIN` to disable the whole section. Restore a complete matching guide and locale release to roll back content. Preserve existing store sessions, orders, buyer links, receipts and payment processing.
