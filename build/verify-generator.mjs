import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium, firefox, webkit } from "playwright";
import http from "node:http";
import bundle from "../node_modules/playwright-core/lib/utilsBundle.js";
import { renderFadeBlur as generate } from "tw-fade/blur";
const progressive = process.env.TW_FADE_PROGRESSIVE !== "0";
const fadeClasses =
  process.env.TW_FADE_WITH_FADE === "1" ? "fade fade-always" : "";
const { PNG } = bundle;
const library = await fs.readFile(
    new URL("../dist/tw-fade.css", import.meta.url),
    "utf8",
  ),
  css = await fs.readFile(new URL("../src/blur.css", import.meta.url), "utf8");
const fixtureCss =
  library +
  css +
  "*{box-sizing:border-box}html,body{margin:0;background:#123452;color:white}.frame{width:320px;outline:3px solid cyan;outline-offset:5px;box-shadow:0 0 12px 9px #020e1f}.scroll{height:260px;scrollbar-width:none}.scroll::-webkit-scrollbar{display:none}.ink{width:1400px;height:1200px}.stage{margin:32px;display:flex;gap:32px}.stripe{background:repeating-linear-gradient(90deg,transparent 0 32px,white 32px 48px,transparent 48px 80px)}.solid{background:white}.blue{background:#257cc8}.darkAlpha{background:rgb(7 19 43/.37)}.alpha{background:rgb(255 255 255/.4)}.disable-filter{filter:none!important}";
let generatedCss = "",
  fixtureHtml = "";
const assets = new Map();
function renderFadeBlur(options) {
  const result = generate({ ...options, assetBase: "/assets/" });
  generatedCss += "\n" + result.css;
  for (const asset of result.assets)
    assets.set("/assets/" + asset.fileName, asset);
  return result.html;
}
const base = '<!doctype html><link rel="stylesheet" href="/styles.css">';
const server = http.createServer((request, response) => {
  response.setHeader(
    "Content-Security-Policy",
    "default-src 'none'; style-src 'self'; img-src 'self'; script-src 'none'; style-src-attr 'none'",
  );
  const isCss = request.url === "/styles.css";
  const asset = assets.get(request.url);
  response.setHeader(
    "Content-Type",
    isCss ? "text/css" : asset ? asset.contentType : "text/html",
  );
  response.end(isCss ? fixtureCss + generatedCss : (asset?.data ?? fixtureHtml));
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const fixtureUrl = `http://127.0.0.1:${server.address().port}`;
async function load(page, html) {
  fixtureHtml = html;
  await page.goto(fixtureUrl, { waitUntil: "load" });
}
try {
  const html = (kind, strength = 6) =>
    renderFadeBlur({
      progressive,
      strength,
      cornerRadius: 20,
      className: `frame ${fadeClasses} fade-blur fade-blur-always`,
      scrollerHtml: `<div class="scroll"><div class="ink ${kind}"></div></div>`,
    });
  function delta(a, b, region) {
    let max = 0,
      sum = 0,
      count = 0;
    for (let y = region.y; y < region.y + region.h; y++)
      for (let x = region.x; x < region.x + region.w; x++)
        for (let c = 0; c < 3; c++) {
          const i = (y * a.width + x) * 4 + c,
            d = Math.abs(a.data[i] - b.data[i]);
          sum += d;
          max = Math.max(max, d);
          count++;
        }
    return { max, mean: sum / count };
  }
  const results = [];
  for (const [browserName, launch] of [
    ["chrome", () => chromium.launch({ channel: "chrome" })],
    ["firefox", () => firefox.launch()],
    ["webkit", () => webkit.launch()],
  ]) {
    if (
      process.env.TW_FADE_BROWSER &&
      process.env.TW_FADE_BROWSER !== browserName
    )
      continue;
    console.log("LAUNCH", browserName);
    const browser = await launch();
    console.log("LAUNCHED", browserName);
    try {
      for (const dpr of [1, 2]) {
        const page = await browser.newPage({
          viewport: { width: 800, height: 600 },
          deviceScaleFactor: dpr,
          javaScriptEnabled: false,
        });
        const captured = {};
        const browserErrors = [];
        let takingScreenshot = false;
        page.on("console", (message) => {
          const isBrowserError = ["warning", "error"].includes(message.type());
          const isWebKitScreenshotStyle =
            browserName === "webkit" &&
            takingScreenshot &&
            message.text() ===
              "Refused to apply a stylesheet because its hash, its nonce, or 'unsafe-inline' does not appear in the style-src directive of the Content Security Policy.";
          if (isBrowserError && !isWebKitScreenshotStyle)
            browserErrors.push(message.text());
        });
        async function capture() {
          takingScreenshot = true;
          try {
            return PNG.sync.read(
              await page.screenshot({ timeout: 10000, caret: "initial" }),
            );
          } finally {
            takingScreenshot = false;
          }
        }
        for (const kind of [
          "stripe",
          "solid",
          "alpha",
          "empty",
          "blue",
          "darkAlpha",
        ]) {
          console.log("PIXELS", browserName, dpr, kind);
          await load(
            page,
            base + '<div class="stage">' + html(kind) + "</div>",
          );
          await page.waitForTimeout(160);
          assert.equal(await page.locator("script").count(), 0);
          const imageOn = await capture();
          captured[kind] = imageOn;
          await page
            .locator(".tw-fade-scroll")
            .evaluateAll((nodes) =>
              nodes.forEach((node) => node.classList.add("disable-filter")),
            );
          await page.waitForTimeout(120);
          const imageOff = await capture();
          const center = delta(imageOn, imageOff, {
              x: 132 * dpr,
              y: 122 * dpr,
              w: 120 * dpr,
              h: 80 * dpr,
            }),
            edge = delta(imageOn, imageOff, {
              x: 60 * dpr,
              y: 40 * dpr,
              w: 264 * dpr,
              h: 28 * dpr,
            }),
            corner = delta(imageOn, imageOff, {
              x: 32 * dpr,
              y: 32 * dpr,
              w: 26 * dpr,
              h: 26 * dpr,
            }),
            outside = delta(imageOn, imageOff, {
              x: 18 * dpr,
              y: 18 * dpr,
              w: 348 * dpr,
              h: 12 * dpr,
            });
          assert.ok(
            center.max <= 1,
            `${browserName} ${dpr} ${kind} center ${center.max}`,
          );
          assert.ok(outside.max <= 1, `${browserName} decoration changed`);
          if (kind === "stripe")
            assert.ok(edge.mean > 1, `${browserName} blur inactive`);
          else
            assert.ok(
              delta(imageOn, imageOff, {
                x: 28 * dpr,
                y: 28 * dpr,
                w: 328 * dpr,
                h: 268 * dpr,
              }).max <= 1,
              `${browserName} ${kind} color/transparency drift`,
            );
          results.push({
            browser: browserName,
            version: browser.version(),
            dpr,
            kind,
            strength: 6,
            center,
            edge,
            corner,
            outside,
          });
        }
        for (const [x, y] of [
          [35, 35],
          [348, 35],
          [35, 288],
          [348, 288],
        ])
          for (let channel = 0; channel < 3; channel++) {
            const offset =
              (y * dpr * captured.solid.width + x * dpr) * 4 + channel;
            assert.ok(
              Math.abs(
                captured.solid.data[offset] - captured.empty.data[offset],
              ) <= 1,
              `${browserName}: content escaped rounded clip`,
            );
          }
        assert.deepEqual(browserErrors, []);
        await page.close();
      }
      if (browserName === "chrome") {
        for (const kind of ["blue", "stripe"]) {
          const page = await browser.newPage({
            viewport: { width: 400, height: 350 },
            javaScriptEnabled: false,
          });
          const cdp = await page.context().newCDPSession(page);
          let releaseSvg, receivedSvg;
          const released = new Promise((resolve) => {
            releaseSvg = resolve;
          });
          const received = new Promise((resolve) => {
            receivedSvg = resolve;
          });
          await page.route("**/*.svg", async (route) => {
            receivedSvg();
            await released;
            await route.continue();
          });
          const capturePendingLoad = async () => {
            const { data } = await cdp.send("Page.captureScreenshot", {
              format: "png",
              captureBeyondViewport: true,
              clip: { x: 0, y: 0, width: 400, height: 350, scale: 1 },
            });
            return PNG.sync.read(Buffer.from(data, "base64"));
          };
          try {
            fixtureHtml = base + '<div class="stage">' + html(kind) + "</div>";
            await page.goto(fixtureUrl, { waitUntil: "domcontentloaded" });
            await Promise.race([
              received,
              page.waitForTimeout(5000).then(() => { throw new Error("SVG was not requested"); }),
            ]);
            await page.waitForTimeout(160);
            const pending = await capturePendingLoad();
            await page.locator(".scroll").evaluate((node) => node.classList.add("disable-filter"));
            const sharp = await capturePendingLoad();
            const bounds = { x: 28, y: 28, w: 328, h: 268 };
            const pendingDelta = delta(pending, sharp, bounds);
            assert.ok(
              pendingDelta.max <= 1,
              `${kind}: pending SVG preserves sharp content ${JSON.stringify(pendingDelta)}`,
            );
            await page.locator(".scroll").evaluate((node) => node.classList.remove("disable-filter"));
            releaseSvg();
            await page.waitForLoadState("load");
            const loaded = await capturePendingLoad();
            const edge = delta(loaded, sharp, { x: 64, y: 34, w: 256, h: 10 });
            if (kind === "blue") {
              assert.ok(delta(loaded, sharp, bounds).max <= 1, "loaded SVG preserves solid color");
            } else {
              assert.ok(edge.mean > 1, "blur starts after SVG loads");
            }
            assert.ok(delta(loaded, sharp, { x: 132, y: 122, w: 100, h: 80 }).max <= 1);
            results.push({ browser: browserName, kind, delayedSvg: true, edge });
          } finally {
            releaseSvg();
            await page.close();
          }
        }
      }
      generatedCss +=
        ".sizing.frame{width:calc(100vw - 64px)}.sizing .scroll{height:calc(100vh - 64px)}";
      for (const size of [0.1, 0.4]) {
        const sizingPage = await browser.newPage({ javaScriptEnabled: false });
        const markup = renderFadeBlur({
          progressive,
          strength: 6,
          size,
          cornerRadius: 100,
          className: "frame sizing fade-blur fade-blur-always",
          scrollerHtml:
            '<div class="scroll"><div class="ink stripe"></div></div>',
        });
        await load(
          sizingPage,
          base + '<div class="stage">' + markup + "</div>",
        );
        for (const viewport of [
          { width: 384, height: 324 },
          { width: 224, height: 164 },
          { width: 520, height: 420 },
        ]) {
          await sizingPage.setViewportSize(viewport);
          await sizingPage
            .locator(".scroll")
            .evaluate((node) => node.classList.remove("disable-filter"));
          await sizingPage.waitForTimeout(160);
          const rect = await sizingPage.locator(".frame").boundingBox();
          assert.ok(Math.abs(rect.width - (viewport.width - 64)) <= 1 / 64);
          assert.ok(Math.abs(rect.height - (viewport.height - 64)) <= 1 / 64);
          const on = PNG.sync.read(
            await sizingPage.screenshot({ caret: "initial" }),
          );
          await sizingPage
            .locator(".scroll")
            .evaluate((node) => node.classList.add("disable-filter"));
          const off = PNG.sync.read(
            await sizingPage.screenshot({ caret: "initial" }),
          );
          const center = delta(on, off, {
            x: Math.floor(rect.x + rect.width / 2 - 5),
            y: Math.floor(rect.y + rect.height / 2 - 5),
            w: 10,
            h: 10,
          });
          assert.ok(
            center.max <= 1,
            `${browserName} size ${size}: resized center remains crisp`,
          );
          await sizingPage.reload({ waitUntil: "load" });
          const fresh = PNG.sync.read(
            await sizingPage.screenshot({ caret: "initial" }),
          );
          const resized = delta(on, fresh, {
            x: 0, y: 0, w: on.width, h: on.height,
          });
          assert.ok(
            resized.max <= 1,
            `${browserName} size ${size}: resize matches a fresh render (${resized.max})`,
          );
          results.push({ browser: browserName, size, viewport, center, resized });
        }
        await sizingPage.close();
      }
      generatedCss +=
        ".direction-stripe{background:repeating-linear-gradient(0deg,white 0 8px,#111 8px 16px)}";
      for (const direction of ["ltr", "rtl"]) {
        const directionPage = await browser.newPage({
          viewport: { width: 400, height: 350 },
          javaScriptEnabled: false,
        });
        const markup = renderFadeBlur({
          progressive,
          strength: 6,
          cornerRadius: 0,
          attributes: { dir: direction },
          className: "frame fade-blur-start fade-blur-always",
          scrollerHtml:
            '<div dir="auto" class="scroll"><div class="ink direction-stripe">مرحبا</div></div>',
        });
        await load(
          directionPage,
          base + '<div class="stage">' + markup + "</div>",
        );
        await directionPage.waitForTimeout(160);
        const on = PNG.sync.read(
          await directionPage.screenshot({ caret: "initial" }),
        );
        await directionPage
          .locator(".scroll")
          .evaluate((node) => node.classList.add("disable-filter"));
        const off = PNG.sync.read(
          await directionPage.screenshot({ caret: "initial" }),
        );
        const left = delta(on, off, { x: 34, y: 80, w: 24, h: 80 }),
          right = delta(on, off, { x: 326, y: 80, w: 24, h: 80 });
        const selected = direction === "ltr" ? left : right,
          unselected = direction === "ltr" ? right : left;
        assert.ok(
          selected.mean > 1,
          `${browserName} ${direction}: logical start blur is visible`,
        );
        assert.ok(
          unselected.max <= 1,
          `${browserName} ${direction}: unselected edge stays sharp`,
        );
        results.push({ browser: browserName, direction, left, right });
        await directionPage.close();
      }
      const page = await browser.newPage({
        viewport: { width: 900, height: 700 },
        javaScriptEnabled: false,
      });
      const mixed = renderFadeBlur({
        progressive,
        strength: 11.5,
        cornerRadius: 20,
        className: "frame fade-bottom fade-blur-top",
        scrollerHtml:
          '<ul class="scroll" aria-label="Native list"><li class="ink"><input type="checkbox" aria-label="Native checkbox"></li></ul>',
      });
      const second = renderFadeBlur({
        progressive,
        strength: 3,
        cornerRadius: 0,
        className: "frame fade-blur-y",
        scrollerHtml:
          '<div class="scroll" tabindex="0" aria-label="Second scroller"><div class="ink stripe"></div></div>',
      });
      await load(
        page,
        base + '<div class="stage">' + mixed + second + "</div>",
      );
      await page.waitForTimeout(200);
      page.setDefaultTimeout(5000);
      console.log("INTERACTIONS", browserName);
      const values = () =>
        page.locator(".tw-fade-generated").evaluateAll((elements) =>
          elements.map((e) => ({
            top: Number(
              getComputedStyle(e.querySelector("feFlood[result=leading]"))
                .floodOpacity,
            ),
            bottom: Number(
              getComputedStyle(e.querySelector("feFlood[result=trailing]"))
                .floodOpacity,
            ),
            opacityTop: getComputedStyle(e).getPropertyValue(
              "--tw-fade-opacity-t",
            ),
            opacityBottom: getComputedStyle(e).getPropertyValue(
              "--tw-fade-opacity-b",
            ),
          })),
        );
      const before = await values(),
        supports = await page.evaluate(() =>
          CSS.supports("animation-timeline:scroll()"),
        );
      assert.equal(before[0].bottom, 0);
      if (supports) {
        assert.equal(before[0].top, 0);
        assert.equal(before[1].top, 0);
      }
      await page.getByLabel("Native checkbox").check();
      assert.equal(await page.getByLabel("Native checkbox").isChecked(), true);
      await page.getByLabel("Native list").evaluate((e) => (e.scrollTop = 240));
      let after = await values();
      for (let attempt = 0; attempt < 50 && after[0].top !== 1; attempt++) {
        await page.waitForTimeout(100);
        after = await values();
      }
      assert.equal(after[0].top, 1);
      assert.equal(after[0].bottom, 0);
      if (supports) assert.equal(after[1].top, 0);
      const ids = await page
        .locator("[id]")
        .evaluateAll((nodes) => nodes.map((e) => e.id));
      assert.equal(new Set(ids).size, ids.length);
      assert.equal(await page.locator("ul.tw-fade-scroll").count(), 1);
      assert.equal(await page.locator("script").count(), 0);
      await page
        .locator(".tw-fade-generated")
        .first()
        .evaluate((e) => {
          e.classList.remove("fade-blur-top");
          e.classList.add("fade-blur-bottom");
        });
      let switched = await values();
      for (
        let attempt = 0;
        attempt < 50 && (switched[0].top !== 0 || switched[0].bottom !== 1);
        attempt++
      ) {
        await page.waitForTimeout(100);
        switched = await values();
      }
      assert.equal(switched[0].top, 0);
      assert.equal(switched[0].bottom, 1);
      results.push({
        browser: browserName,
        interactions: "passed",
        before,
        after,
        switched,
        scriptCount: 0,
      });
      await page.close();
    } catch (error) {
      console.log(error.stack);
      throw error;
    } finally {
      await browser.close();
    }
  }
  for (const config of [
    { strength: -1 },
    { strength: Infinity },
    { strength: "6px" },
    { size: 0.5 },
    { cornerRadius: -1 },
    { scrollerHtml: "<div></div><div></div>" },
    { scrollerHtml: "<span></span>" },
    { className: "fade-size-lg fade-blur-y" },
  ])
    assert.throws(
      () => renderFadeBlur({ scrollerHtml: "<div></div>", ...config }),
      TypeError,
    );
  for (const strength of [0, 2.5, 3, 6, 12, 32, 96, 256.5])
    assert.ok(
      renderFadeBlur({ progressive, strength, scrollerHtml: "<div></div>" })
        .length > 0,
    );
  await fs.mkdir(new URL("../.tmp/generator-verification/", import.meta.url), {
    recursive: true,
  });
  await fs.writeFile(
    new URL(
      progressive
        ? "../.tmp/generator-verification/progressive.json"
        : "../.tmp/generator-verification/standard.json",
      import.meta.url,
    ),
    JSON.stringify(results, null, 2) + "\n",
  );
  console.log(
    "PASS",
    results.length,
    "browser cases; native markup, independent effects/scrollers, transparency, crisp centers, decoration, input validation and fractional strength",
  );
} finally {
  server.close();
}
