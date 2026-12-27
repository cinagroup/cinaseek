// Run only against a throwaway copy made by prepareMobile. Never patch the shipping client.
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { createServer } from "node:https";
import { stripTypeScriptTypes } from "node:module";
import { join, resolve } from "node:path";

const read = (file) => readFileSync(file, "utf8");
const dir = realpathSync(process.argv[2]);
const tmp = realpathSync(process.argv[3]);
const platform = process.argv[4];
assert.match(platform, /^(android|ios)$/);
assert.ok(dir.startsWith(realpathSync(".wrangler") + "/cinatoken-mobile-"));
const target = platform === "ios" ? "ios/App/App" : "android/app/src/main/assets";
const config = join(dir, target, "capacitor.config.json");
const mobile = JSON.parse(read(config));
assert.equal(mobile.appId, "ai.cinaseek.app.staging");
assert.equal(mobile.server.allowNavigation[0], "seek.example");
assert.equal(mobile.server.cleartext, false);
assert.deepEqual(mobile.includePlugins, []);
mobile.server.allowNavigation = ["127.0.0.1"];
writeFileSync(config, JSON.stringify(mobile));
for (const page of ["index.html", "offline.html"]) {
  const file = join(dir, target, "public", page);
  const original = read(file);
  assert.ok(original.includes("https://seek.example/token/account"));
  writeFileSync(file, original.replaceAll("https://seek.example", "https://127.0.0.1:9443"));
}
if (platform === "android") {
  const res = join(dir, "android/app/src/debug/res");
  mkdirSync(join(res, "raw"), { recursive: true });
  mkdirSync(join(res, "xml"), { recursive: true });
  writeFileSync(join(res, "raw/loopback.pem"), read(join(tmp, "root.pem")));
  writeFileSync(join(res, "xml/loopback.xml"), '<network-security-config><base-config cleartextTrafficPermitted="false"><trust-anchors><certificates src="@raw/loopback"/></trust-anchors></base-config></network-security-config>');
  const manifest = join(dir, "android/app/src/main/AndroidManifest.xml");
  writeFileSync(manifest, read(manifest).replace("<application", '<application android:networkSecurityConfig="@xml/loopback"'));
}

// Serve the same account client and response validators as the app. The local HTTP
// fixture models an external grant changing while the device is in the background.
const modules = new Map();
for (const name of ["account", "consent", "navigation", "cinatoken"]) {
  const file = name === "cinatoken" ? "packages/workshop-shared/src/cinatoken.ts"
    : "packages/workshop-frontend/src/features/cinatoken/" + name + ".ts";
  const js = stripTypeScriptTypes(read(file))
    .replaceAll("@gadgets/workshop-shared/cinatoken", "/cinatoken")
    .replaceAll("import.meta.env.", "globalThis.fixtureEnv.");
  modules.set("/" + name, js);
}
const id = randomUUID();
const csrf = randomBytes(32).toString("hex");
const html = '<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><main>CinaSeek account test</main><script type="module" src="/device"></script></body></html>';
modules.set("/device", `
globalThis.fixtureEnv = { VITE_CINATOKEN_STAGING_ORIGIN: 'https://seek.example' };
const post = path => fetch(path, {method: "POST"});
try {
  const { loadAccount, disconnect } = await import('/account');
  const signal = new AbortController().signal;
  const status = () => loadAccount(false, signal);
  if ((await status()).account.status !== 'unlinked') throw Error('initial');
  document.querySelector('main').textContent = 'Unlinked';
  let busy = false;
  const refresh = async () => {
    if (busy || document.hidden) return;
    busy = true;
    try {
      const data = await status();
      if (data.account.status === 'unlinked') return;
      if (data.account.status !== 'active' || data.account.chat || data.account.workspace !== 'Fixture') throw Error('grant');
      document.querySelector('main').textContent = 'Read only';
      await disconnect(data, signal);
      if ((await status()).account.status !== 'unlinked') throw Error('disconnect');
      document.querySelector('main').textContent = 'Disconnected';
      await post('/complete');
    } catch { await post('/failed'); }
    finally { busy = false; }
  };
  document.addEventListener('visibilitychange', refresh);
  window.addEventListener('focus', refresh);
  await post('/initial');
} catch { await post('/failed'); }
`);
let revoked = false;
let reads = 0;
const stamp = name => writeFileSync(join(tmp, name), "ok");
const server = createServer({ key: read(join(tmp, "server.key")), cert: read(join(tmp, "server.pem")) }, async (req, res) => {
  const send = (mime, body) => res.writeHead(200, { "Content-Type": mime, "Cache-Control": "no-store",
    "Content-Security-Policy": "default-src 'self'; object-src 'none'; base-uri 'none'" }).end(body);
  if (req.headers.host !== "127.0.0.1:9443" || !req.headers["user-agent"]?.includes("CinaSeekMobile/")) {
    return res.writeHead(403).end();
  }
  const path = req.url;
  const linked = existsSync(join(tmp, "approved")) && !revoked;
  if (req.method === "GET") {
    if (path === "/token/account") return send("text/html", html);
    if (modules.has(path)) return send("text/javascript", modules.get(path));
    if (path === "/api/token/v1/status") {
      reads++;
      const grant = linked ? { status: "active", id, expiresAt: Date.now() + 60000, type: "personal", workspace: "Fixture",
        chat: false, budget: "finite", remaining: "0.000000", spent: "0.000000", wallet: "0.000000", currency: "USD", resetAt: null } : { status: "unlinked" };
      console.log("WebView status", grant.status);
      return send("application/json", JSON.stringify({ ...grant, csrf }));
    }
  }
  if (req.method === "POST" && req.headers.origin === "https://127.0.0.1:9443") {
    if (path === "/initial" && reads > 0 && !linked && !revoked) stamp("initial");
    if (path === "/failed") stamp("failed");
    if (path === "/complete" && reads >= 3 && revoked) stamp("complete");
    if (path === "/api/token/v1/disconnect" && linked && req.headers["x-cinatoken-csrf"] === csrf) {
      let body = "";
      for await (const chunk of req) body += chunk;
      if (body === JSON.stringify({ id })) revoked = true;
    }
    return send("application/json", JSON.stringify({ ok: revoked }));
  }
  return res.writeHead(404).end();
});
server.listen(9443, "127.0.0.1", () => stamp("ready"));
