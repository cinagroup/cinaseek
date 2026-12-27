import assert from "node:assert/strict";
import { test } from "node:test";
import { createInstanceConfigs } from "./deploy-cloudflare.mjs";
import { mobileHosts, prepareMobile } from "./preview/cinatoken-mobile.ts";

function manifests(chat = false) {
  const domain = "qa.cinaseek.ai";
  const tokenStagingProxy = "cinatoken-proxy-qa-staging";
  const { configs } = createInstanceConfigs({
    domain, tokenDomain: domain, tokenStagingProxy,
    accessIssuer: "https://qa.cloudflareaccess.com",
    accessAudience: "test",
    tokenAdminService: "cinatoken-admin-qa-staging",
    tokenProxyService: chat ? tokenStagingProxy : undefined,
  });
  return [configs.router, configs["workshop-backend"]];
}

test("mobile staging uses the deployment's hosts and leaves the token portal outside the WebView", () => {
  for (const chat of [false, true]) {
    const hosts = mobileHosts(...manifests(chat));
    assert.deepEqual(hosts, ["qa.cinaseek.ai", "auth.qa.cinaseek.ai", "qa.cloudflareaccess.com"]);
    assert.ok(!hosts.includes("token.qa.cinaseek.ai"));
  }
});

test("mobile staging rejects missing Access, mixed services and public transports", () => {
  for (const change of [
    (router) => { delete router.vars.CINATOKEN_STAGING; },
    (_, backend) => { delete backend.vars.CINATOKEN_STAGING; },
    (_, backend) => { backend.vars.CF_ACCESS_AUD = ""; },
    (_, backend) => { backend.vars.CF_ACCESS_ISS = "https://not-access.example"; },
    (_, backend) => { backend.vars.CINATOKEN_ADMIN_HTTPS = "https://token.cinaseek.si"; },
    (_, backend) => { backend.vars.CINATOKEN_PROXY_HTTPS = "https://api.token.cinaseek.si"; },
    (_, backend) => { backend.name = "other"; },
    (_, backend) => { backend.services.find(s => s.binding === "CINATOKEN_ADMIN").service = "cinatoken-admin"; },
    (_, backend) => { backend.services.find(s => s.binding === "CINATOKEN_PROXY").service = "cinatoken-proxy-other-staging"; },
    (router) => { router.services.push({ binding: "CINATOKEN_CATALOG", service: "cinatoken-proxy" }); },
    (router) => { router.vars.CINATOKEN_CATALOG_ORIGIN = "https://other.example"; },
  ]) {
    const [router, backend] = manifests(true);
    change(router, backend);
    assert.throws(() => mobileHosts(router, backend));
  }
});

test("mobile builds do not accept a supplied redirect, production, or a non-HTTPS site", () => {
  assert.throws(() => prepareMobile([]));
  assert.throws(() => prepareMobile(["--fixture", "https://cinaseek.ai"]));
  for (const value of ["https://cinaseek.ai", "https://cinaseek.si", "https://token.cinaseek.si",
    "https://user@qa.example", "https://qa.example/path", "https://127.0.0.1", "http://qa.example"]) {
    const [router, backend] = manifests();
    router.vars.CINATOKEN_CATALOG_ORIGIN = backend.vars.PUBLIC_BASE_URL = value;
    assert.throws(() => mobileHosts(router, backend));
  }
});
