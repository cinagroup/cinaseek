// Prepare separate native projects. Never sync a test domain into the shipping shell.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  chmodSync, copyFileSync, lstatSync, mkdirSync, mkdtempSync, readFileSync,
  rmSync, symlinkSync, writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import mobile from "../../packages/app-mobile/capacitor.config.ts";
import { normalizeAccessAudience, normalizeAccessIssuer, normalizeDomain } from "../deploy-cloudflare.mjs";

const root = resolve(import.meta.dirname, "../..");
const source = join(root, "packages/app-mobile");
const appId = "ai.cinaseek.app.staging";
const appName = "CinaSeek Staging";

type Worker = {
  name: string;
  vars: Record<string, string>;
  services: { binding: string; service: string }[];
};

function binding(worker: Worker, name: string) {
  const entries = worker.services.filter(s => s.binding === name);
  assert.ok(entries.length === 1 && entries[0].service, "Missing or ambiguous " + name);
  return entries[0].service;
}

/** Read only the two manifests emitted by writeInstanceConfigs, never a site supplied by a link. */
export function mobileHosts(router: Worker, backend: Worker) {
  const vars = backend.vars;
  const origin = new URL(vars.PUBLIC_BASE_URL);
  const host = normalizeDomain(origin.hostname);
  const proxy = binding(router, "CINATOKEN_CATALOG");
  assert.ok(
    vars.PUBLIC_BASE_URL === "https://" + host && host.length <= 247 &&
    !["cinaseek.ai", "cinaseek.si", "token.cinaseek.si", "auth.cinaseek.ai", "auth.cinaseek.si"].includes(host) &&
    !/^[\d.]+$/.test(host) &&
    vars.CINATOKEN_STAGING === "true" && router.vars.CINATOKEN_STAGING === "true" &&
    router.vars.CINATOKEN_CATALOG_ORIGIN === origin.origin &&
    binding(router, "WORKSHOP_BACKEND") === backend.name &&
    !vars.CINATOKEN_ADMIN_HTTPS && !vars.CINATOKEN_PROXY_HTTPS &&
    /^cinatoken-proxy(?:-[a-z0-9]+)*-staging$/.test(proxy) && proxy.length <= 63 &&
    (proxy !== "cinatoken-proxy-seek-staging" || host === "seek.example") &&
    binding(backend, "CINATOKEN_ADMIN") === proxy.replace("cinatoken-proxy-", "cinatoken-admin-") &&
    (!backend.services.some(s => s.binding === "CINATOKEN_PROXY") || binding(backend, "CINATOKEN_PROXY") === proxy),
    "Expected a matching, isolated CinaToken account deployment",
  );
  normalizeAccessAudience(vars.CF_ACCESS_AUD);
  const issuer = new URL(normalizeAccessIssuer(vars.CF_ACCESS_ISS));
  // token.<host> must stay external so that Capacitor hands it to the OS browser.
  assert.ok(issuer.hostname !== "token." + host, "Portal must be outside the WebView");
  return [host, "auth." + host, issuer.hostname];
}

function projectHosts(args: string[]) {
  if (args.length === 1 && args[0] === "--fixture") {
    return ["seek.example", "identity.example.invalid", "access.example.invalid"];
  }
  assert.ok(args.length === 2 && args[0] === "--state-dir" && args[1], "Use --fixture or --state-dir <directory>");
  const read = (name: string): Worker => JSON.parse(readFileSync(join(args[1], name + ".jsonc"), "utf8"));
  return mobileHosts(read("router"), read("workshop-backend"));
}

/** Sync the Android and iOS assets in an ignored, independent directory. No signing or publishing. */
export function prepareMobile(args: string[]) {
  const hosts = projectHosts(args);
  const account = "https://" + hosts[0] + "/token/account";
  const parent = join(root, ".wrangler");
  mkdirSync(parent, { recursive: true });
  const dir = mkdtempSync(join(parent, "cinatoken-mobile-"));
  const file = (name: string) => join(dir, name);
  function replace(name: string, pattern: string, value: string, count: number) {
    const text = readFileSync(file(name), "utf8");
    assert.equal(text.split(pattern).length - 1, count, "Unexpected template in " + name);
    writeFileSync(file(name), text.replaceAll(pattern, value));
  }
  try {
    // Exclude generated assets, user signing files, local properties and build caches.
    const files = execFileSync("git", ["ls-files", "-z", "--", "android", "ios", "web", "package.json"],
      { cwd: source, encoding: "utf8" });
    for (const name of files.split("\0").filter(Boolean)) {
      const input = join(source, name);
      assert.ok(lstatSync(input).isFile());
      mkdirSync(dirname(file(name)), { recursive: true });
      copyFileSync(input, file(name));
    }
    symlinkSync(join(source, "node_modules"), file("node_modules"), "junction");
    copyFileSync(join(root, "packages/workshop-frontend/public/logo.png"), file("web/logo.png"));
    for (const name of ["web/index.html", "web/offline.html"]) {
      replace(name, "https://cinaseek.ai/", account, 1);
    }
    replace("web/index.html", "connect-src https://cinaseek.ai", "connect-src https://" + hosts[0], 1);
    // The Java namespace stays unchanged. A different application ID gives the
    // staging app independent installation, cookies and WebView storage.
    replace("android/app/build.gradle", 'applicationId "ai.cinaseek.app"', 'applicationId "' + appId + '"', 1);
    replace("android/app/src/androidTest/java/ai/cinaseek/app/ExampleInstrumentedTest.java",
      '"ai.cinaseek.app"', '"' + appId + '"', 1);
    const strings = "android/app/src/main/res/values/strings.xml";
    replace(strings, ">ai.cinaseek.app<", ">" + appId + "<", 2);
    replace(strings, ">CinaSeek<", ">" + appName + "<", 2);
    replace("ios/App/App.xcodeproj/project.pbxproj", "PRODUCT_BUNDLE_IDENTIFIER = ai.cinaseek.app;",
      "PRODUCT_BUNDLE_IDENTIFIER = " + appId + ";", 2);
    replace("ios/App/App/Info.plist", "<string>CinaSeek</string>", "<string>" + appName + "</string>", 1);
    const config = { ...mobile, appId, appName, server: { ...mobile.server, allowNavigation: hosts } };
    writeFileSync(file("capacitor.config.json"), JSON.stringify(config));
    chmodSync(file("android/gradlew"), 0o755);
    for (const [action, platform, assets] of [
      ["sync", "android", "android/app/src/main/assets"],
      ["copy", "ios", "ios/App/App"],
    ]) {
      execFileSync(process.execPath, [join(source, "node_modules/@capacitor/cli/bin/capacitor"), action, platform],
        { cwd: dir, stdio: "inherit", env: { ...process.env, CI: "true" } });
      const native = JSON.parse(readFileSync(file(assets + "/capacitor.config.json"), "utf8"));
      assert.equal(native.appId, appId);
      assert.deepEqual(native.server.allowNavigation, hosts);
      assert.deepEqual(native.includePlugins, []);
      assert.equal(native.server.cleartext, false);
      assert.equal(native.server.url, undefined);
      assert.equal(native.server.errorPath, "offline.html");
      assert.match(native.appendUserAgent, / CinaSeekMobile\//);
      for (const page of ["index.html", "offline.html"]) {
        const html = readFileSync(file(assets + "/public/" + page), "utf8");
        assert.ok(html.includes("window.location.replace('" + account + "')") && !html.includes("https://cinaseek.ai"));
      }
    }
    return dir;
  } catch (error) {
    rmSync(dir, { recursive: true, force: true });
    throw error;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(prepareMobile(process.argv.slice(2)));
}
