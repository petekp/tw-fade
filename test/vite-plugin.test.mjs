import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import twFade from "tw-fade/vite";

function resolvedConfig(root, overrides = {}) {
  const basePlugin = { name: "tw-fade" };
  return {
    root,
    base: "/app/",
    appType: "spa",
    publicDir: path.join(root, "public"),
    build: { ssr: false },
    plugins: [basePlugin],
    logger: { error() {} },
    ...overrides,
  };
}

test("tw-fade/vite enforces SPA, single-instance, same-origin base, option exclusivity, and public/tw-fade guards", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "tw-fade-vite-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));

  await assert.rejects(
    twFade().configResolved(resolvedConfig(root, { build: { ssr: true } })),
    /client-side HTML apps only/,
  );
  await assert.rejects(
    twFade().configResolved(resolvedConfig(root, { appType: "custom" })),
    /client-side HTML apps only/,
  );
  await assert.rejects(
    twFade().configResolved(
      resolvedConfig(root, { plugins: [{ name: "tw-fade" }, { name: "tw-fade" }] }),
    ),
    /installed more than once/,
  );
  await assert.rejects(
    twFade().configResolved(resolvedConfig(root, { base: "./" })),
    /same-origin absolute base path/,
  );
  await assert.rejects(
    twFade().configResolved(resolvedConfig(root, { base: "//cdn.example.com/" })),
    /same-origin absolute base path/,
  );

  await fs.mkdir(path.join(root, "public", "tw-fade"), { recursive: true });
  await assert.rejects(
    twFade().configResolved(resolvedConfig(root)),
    /public\/tw-fade already exists/,
  );
  await fs.rm(path.join(root, "public"), { recursive: true, force: true });

  await fs.writeFile(
    path.join(root, "tw-fade.config.json"),
    JSON.stringify({ version: 1, profiles: { default: {} } }),
  );
  await assert.rejects(
    twFade({ version: 1, profiles: { default: {} } }).configResolved(resolvedConfig(root)),
    /not both/,
  );

  const mpaPlugin = twFade();
  await mpaPlugin.configResolved(resolvedConfig(root, { appType: "mpa" }));
  const mpaTags = mpaPlugin.transformIndexHtml.handler(
    "<!doctype html><html><head></head><body></body></html>",
  );
  assert.equal(mpaTags.length, 2);

  const pkg = JSON.parse(
    await fs.readFile(new URL("../package.json", import.meta.url), "utf8"),
  );
  assert.equal(pkg.exports["./vite"].import, "./src/init/vite.mjs");
  assert.equal(pkg.exports["./vite"].default, "./src/init/vite.mjs");
  assert.equal(pkg.exports["./vite"].node, "./src/init/vite.mjs");
  assert.equal(pkg.exports["./vite"].types, "./src/init/vite.d.mts");
});

test("tw-fade/vite serves dev assets, injects stylesheet and filter bank, reloads on config edits, and emits build assets", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "tw-fade-vite-run-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));

  const plugin = twFade();
  const config = resolvedConfig(root);
  await plugin.configResolved(config);

  const injected = plugin.transformIndexHtml.handler("<!doctype html><html><head></head><body></body></html>");
  assert.equal(injected.length, 2);
  assert.equal(injected[0].tag, "link");
  assert.match(injected[0].attrs.href, /^\/app\/tw-fade\/blur-[a-f0-9]{16}\.css$/);
  assert.equal(injected[1].tag, "svg");
  assert.equal(injected[1].attrs.class, "tw-fade-filter-bank");

  assert.throws(
    () =>
      plugin.transformIndexHtml.handler(
        '<!doctype html><html><body><svg class="tw-fade-filter-bank"></svg></body></html>',
      ),
    /Remove the manually installed tw-fade bank/,
  );

  const watcher = Object.assign(new EventEmitter(), { add() {} });
  const httpServer = new EventEmitter();
  const wsMessages = [];
  const middlewares = [];
  plugin.configureServer({
    watcher,
    httpServer,
    config,
    ws: { send: (msg) => wsMessages.push(msg) },
    middlewares: { use: (fn) => middlewares.push(fn) },
  });
  assert.equal(middlewares.length, 1);

  const serve = (url) =>
    new Promise((resolve) => {
      const headers = new Map();
      middlewares[0](
        { url },
        {
          setHeader: (k, v) => headers.set(k.toLowerCase(), v),
          end: (body) => resolve({ hit: true, headers, body }),
        },
        () => resolve({ hit: false }),
      );
    });

  const cssRes = await serve(injected[0].attrs.href);
  assert.equal(cssRes.hit, true);
  assert.equal(cssRes.headers.get("content-type"), "text/css");
  assert.equal(cssRes.headers.get("cache-control"), "no-store");

  const missRes = await serve("/app/other.js");
  assert.equal(missRes.hit, false);

  const configFile = path.join(root, "tw-fade.config.json");
  await fs.writeFile(
    configFile,
    JSON.stringify({ version: 1, profiles: { rail: { axis: "x", strength: 5 } } }),
  );
  watcher.emit("change", configFile);
  for (let i = 0; i < 40 && wsMessages.length === 0; i++) {
    await new Promise((r) => setTimeout(r, 25));
  }
  assert.equal(wsMessages.at(-1)?.type, "full-reload");

  const emitted = [];
  plugin.generateBundle.call({ emitFile: (entry) => emitted.push(entry) });
  assert.ok(emitted.some((entry) => /^tw-fade\/blur-[a-f0-9]{16}\.css$/.test(entry.fileName)));
  assert.ok(emitted.some((entry) => entry.fileName === "tw-fade/manifest.json"));
  assert.ok(emitted.some((entry) => /^tw-fade\/mask-[a-f0-9]{16}\.png$/.test(entry.fileName)));
  assert.equal(emitted.some((entry) => entry.fileName.endsWith(".svg")), false);

  httpServer.emit("close");
  assert.equal(watcher.listenerCount("change"), 0);
});
