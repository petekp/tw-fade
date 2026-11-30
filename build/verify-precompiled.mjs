import assert from "node:assert/strict";
import http from "node:http";
import { parseFragment } from "parse5";
import { chromium } from "playwright";
import bundle from "../node_modules/playwright-core/lib/utilsBundle.js";
import { compileArtifacts } from "../src/init/artifacts.mjs";

const { PNG } = bundle;
const walk = (node) => [node, ...(node.childNodes ?? []).flatMap(walk)];
const getAttr = (node, name) =>
  node.attrs?.find((entry) => entry.name === name)?.value;

const artifacts = await compileArtifacts(
  {
    version: 1,
    profiles: {
      default: { axis: "y", strength: 6 },
      rail: { axis: "x", strength: 6, progressive: { stops: 4 } },
      compact: { axis: "x", strength: 12 },
    },
  },
  { assetBase: "/tw-fade/" },
);

assert.equal(
  [...artifacts.files.keys()].some((name) => name.endsWith(".svg")),
  false,
  "compiled artifacts must inline SVG filters instead of emitting external .svg files",
);

const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8">
  <link rel="stylesheet" href="/tw-fade/${artifacts.cssFileName}">
  <style>
    * { box-sizing: border-box; }
    html, body { margin: 0; background: #123452; color: #fff; }
    .stage { display: flex; gap: 24px; padding: 24px; }
    .card { width: 220px; --fade-blur-corner-radius: 16px; }
    .vscroll { height: 200px; scrollbar-width: none; }
    .vscroll::-webkit-scrollbar { display: none; }
    .vcontent { height: 760px; background: repeating-linear-gradient(90deg, transparent 0 20px, #fff 20px 36px, transparent 36px 56px); }
    .hscroll { width: 220px; height: 140px; display: flex; scrollbar-width: none; }
    .hscroll::-webkit-scrollbar { display: none; }
    .hcontent { flex: none; width: 760px; height: 140px; background: repeating-linear-gradient(0deg, #fff 0 10px, #111 10px 20px); }
    .compact-row { display: flex; gap: 24px; padding: 0 24px; }
    .compact-card { width: 240px; }
    .compact { width: 240px; height: 40px; display: flex; scrollbar-width: none; }
    .compact-20 { width: 240px; height: 20px; display: flex; scrollbar-width: none; }
    .compact::-webkit-scrollbar, .compact-20::-webkit-scrollbar { display: none; }
    .compact-content { flex: none; width: 760px; height: 40px; background: repeating-linear-gradient(90deg, #fff 0 12px, #111 12px 24px); }
    .compact-solid { flex: none; width: 760px; height: 20px; background: #257cc8; }
    .disable-filter { filter: none !important; }
  </style>
</head>
<body>
  <div class="stage">
    <div class="card fade-blur-frame">
      <div id="v" class="vscroll fade-blur-scroll fade-y fade-blur-y" tabindex="0">
        <div class="vcontent"></div>
      </div>
    </div>
    <div id="hframe" dir="ltr" class="card fade-blur-frame">
      <div id="h" class="hscroll fade-blur-scroll fade-blur-rail" tabindex="0">
        <div class="hcontent"></div>
      </div>
    </div>
    <div class="card fade-blur-frame">
      <div id="text-only" class="vscroll fade-blur-scroll fade-blur-y" style="line-height:28px;padding:8px">
        ${"Line of text inside a childless text-node scroller.<br>".repeat(24)}
      </div>
    </div>
  </div>
  <div class="compact-row">
    <div class="compact-card fade-blur-frame">
      <div id="compact" class="compact fade-blur-scroll fade-blur-compact" tabindex="0">
        <div class="compact-content"></div>
      </div>
    </div>
    <div class="compact-card fade-blur-frame">
      <div id="compact-solid" class="compact-20 fade-blur-scroll fade-blur-compact" tabindex="0">
        <div class="compact-solid"></div>
      </div>
    </div>
  </div>
  <svg xmlns="http://www.w3.org/2000/svg" class="tw-fade-filter-bank" aria-hidden="true" focusable="false" width="0" height="0">${artifacts.definitions}</svg>
</body>
</html>`;

async function decodePngRegion(page, base64, region) {
  return page.evaluate(
    async ({ src, rect }) => {
      const img = new Image();
      img.src = `data:image/png;base64,${src}`;
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = rect.w;
      canvas.height = rect.h;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, rect.x, rect.y, rect.w, rect.h, 0, 0, rect.w, rect.h);
      return [...ctx.getImageData(0, 0, rect.w, rect.h).data];
    },
    { src: base64, rect: region },
  );
}

function regionDelta(a, b) {
  let max = 0;
  let sum = 0;
  let count = 0;
  for (let i = 0; i < a.length; i += 4) {
    for (let c = 0; c < 3; c++) {
      const d = Math.abs(a[i + c] - b[i + c]);
      if (d > max) max = d;
      sum += d;
      count++;
    }
  }
  return { max, mean: sum / count };
}

let httpAssetRequests = 0;
const server = http.createServer((request, response) => {
  const url = new URL(request.url ?? "/", "http://127.0.0.1");
  if (url.pathname === "/") {
    response.writeHead(200, { "Content-Type": "text/html", "Cache-Control": "no-store" });
    response.end(html);
    return;
  }
  if (url.pathname.startsWith("/tw-fade/")) {
    const name = url.pathname.slice("/tw-fade/".length);
    const data = artifacts.files.get(name);
    if (data !== undefined) {
      httpAssetRequests++;
      const contentType = name.endsWith(".css")
        ? "text/css"
        : name.endsWith(".png")
          ? "image/png"
          : "application/json";
      response.writeHead(200, { "Content-Type": contentType, "Cache-Control": "no-store" });
      response.end(Buffer.from(data));
      return;
    }
  }
  response.writeHead(404).end("Not found");
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const baseUrl = `http://127.0.0.1:${server.address().port}/`;

const launchArgs = [
  "--use-gl=angle",
  "--use-angle=metal",
  "--enable-gpu-rasterization",
];
const browser = await chromium
  .launch({ headless: true, args: launchArgs })
  .catch(() => chromium.launch({ channel: "chrome", headless: true, args: launchArgs }));
try {
  const page = await browser.newPage({ viewport: { width: 800, height: 340 } });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Network.enable");
  await page.goto(baseUrl, { waitUntil: "load" });
  await page.waitForTimeout(120);

  const activeFloods = async (selector) => {
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );
    return page.locator(selector).evaluate((el) => {
      const filter = getComputedStyle(el).filter;
      if (!filter || filter === "none") return null;
      const refs = [...filter.matchAll(/url\(["']?([^"')]+)["']?\)/g)].map((m) => m[1]);
      if (refs.some((ref) => /\.svg/i.test(ref))) {
        throw new Error(`Unexpected external SVG filter reference: ${filter}`);
      }
      const fragments = refs.map((ref) => new URL(ref, location.href).hash.slice(1));
      if (fragments.length !== 1) {
        throw new Error(`Expected single inline SVG filter reference, got ${filter}`);
      }
      const targetId = fragments[0];
      if (!targetId) return null;
      const node = document.getElementById(targetId);
      if (!node) throw new Error(`Missing inline SVG filter #${targetId}`);
      return [...node.querySelectorAll("feFlood[flood-opacity]")].map((n) =>
        Number(n.getAttribute("flood-opacity")),
      );
    });
  };

  assert.deepEqual(await activeFloods("#v"), [0, 1], "vertical start: trailing only");
  const frameOverlayContent = await page.locator(".fade-blur-frame").first().evaluate(
    (el) => getComputedStyle(el, "::after").content,
  );
  assert.equal(frameOverlayContent, "none", "Chrome must not activate the Safari ::after overlay");
  await page.locator("#v").evaluate((el) => {
    el.scrollTop = 240;
  });
  await page.waitForTimeout(80);
  assert.deepEqual(await activeFloods("#v"), [1, 1], "vertical mid: both edges");

  const shotOn = (await page.screenshot({ caret: "initial" })).toString("base64");
  await page.locator("#v").evaluate((el) => el.classList.add("disable-filter"));
  await page.waitForTimeout(60);
  const shotOff = (await page.screenshot({ caret: "initial" })).toString("base64");
  await page.locator("#v").evaluate((el) => el.classList.remove("disable-filter"));

  const vBox = await page.locator("#v").boundingBox();
  const centerDelta = regionDelta(
    await decodePngRegion(page, shotOn, {
      x: Math.round(vBox.x + 40),
      y: Math.round(vBox.y + 80),
      w: 140,
      h: 40,
    }),
    await decodePngRegion(page, shotOff, {
      x: Math.round(vBox.x + 40),
      y: Math.round(vBox.y + 80),
      w: 140,
      h: 40,
    }),
  );
  const topEdgeDelta = regionDelta(
    await decodePngRegion(page, shotOn, {
      x: Math.round(vBox.x + 24),
      y: Math.round(vBox.y + 8),
      w: 170,
      h: 20,
    }),
    await decodePngRegion(page, shotOff, {
      x: Math.round(vBox.x + 24),
      y: Math.round(vBox.y + 8),
      w: 170,
      h: 20,
    }),
  );
  assert.ok(centerDelta.max <= 1, `precompiled center stayed sharp (${centerDelta.max})`);
  assert.ok(topEdgeDelta.mean > 1, `precompiled top blur rendered (${topEdgeDelta.mean})`);

  await page.locator("#v").evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  await page.waitForTimeout(80);
  assert.deepEqual(await activeFloods("#v"), [1, 0], "vertical bottom: leading only");

  await page.locator("#v").evaluate((el) => el.classList.add("fade-blur-none"));
  await page.waitForTimeout(60);
  assert.equal(await page.locator("#v").evaluate((el) => getComputedStyle(el).filter), "none");
  await page.locator("#v").evaluate((el) => {
    el.classList.remove("fade-blur-none");
    el.classList.add("fade-blur-always");
  });
  await page.waitForTimeout(60);
  assert.deepEqual(await activeFloods("#v"), [1, 1], "fade-blur-always forces both edges");

  assert.deepEqual(await activeFloods("#h"), [0, 1], "horizontal LTR start: right edge blurred");
  await page.locator("#hframe").evaluate((el) => el.setAttribute("dir", "rtl"));
  await page.waitForTimeout(80);
  assert.deepEqual(await activeFloods("#h"), [1, 0], "horizontal RTL start: physical left edge blurred");
  await page.locator("#h").evaluate((el) => {
    el.parentElement.style.width = "220.4px";
    el.style.width = "220.4px";
    el.firstElementChild.style.width = "760.7px";
    el.scrollLeft = -1e9;
  });
  await page.waitForTimeout(80);
  assert.deepEqual(
    await activeFloods("#h"),
    [0, 1],
    "subpixel horizontal RTL max-scroll reaches 0 physical left-edge blur",
  );

  assert.deepEqual(await activeFloods("#text-only"), [0, 1], "pseudo-element timeline gates top at scrollTop=0");

  assert.deepEqual(await activeFloods("#compact"), [0, 1], "compact 240x40 bar at strength 12 activates trailing edge");
  assert.deepEqual(await activeFloods("#compact-solid"), [0, 1], "compact 240x20 solid bar at strength 12 activates trailing edge");
  const compactBox = await page.locator("#compact").boundingBox();
  const compactSolidBox = await page.locator("#compact-solid").boundingBox();
  const compactOn = (await page.screenshot({ caret: "initial" })).toString("base64");
  await page.locator("#compact, #compact-solid").evaluateAll((nodes) => nodes.forEach((el) => el.classList.add("disable-filter")));
  await page.waitForTimeout(60);
  const compactOff = (await page.screenshot({ caret: "initial" })).toString("base64");
  await page.locator("#compact, #compact-solid").evaluateAll((nodes) => nodes.forEach((el) => el.classList.remove("disable-filter")));
  const compactCenter = regionDelta(
    await decodePngRegion(page, compactOn, {
      x: Math.round(compactBox.x + 80),
      y: Math.round(compactBox.y + 8),
      w: 80,
      h: 24,
    }),
    await decodePngRegion(page, compactOff, {
      x: Math.round(compactBox.x + 80),
      y: Math.round(compactBox.y + 8),
      w: 80,
      h: 24,
    }),
  );
  const compactRightEdge = regionDelta(
    await decodePngRegion(page, compactOn, {
      x: Math.round(compactBox.x + compactBox.width - 28),
      y: Math.round(compactBox.y + 6),
      w: 22,
      h: 28,
    }),
    await decodePngRegion(page, compactOff, {
      x: Math.round(compactBox.x + compactBox.width - 28),
      y: Math.round(compactBox.y + 6),
      w: 22,
      h: 28,
    }),
  );
  const compactSolidDelta = regionDelta(
    await decodePngRegion(page, compactOn, {
      x: Math.round(compactSolidBox.x),
      y: Math.round(compactSolidBox.y),
      w: Math.round(compactSolidBox.width),
      h: Math.round(compactSolidBox.height),
    }),
    await decodePngRegion(page, compactOff, {
      x: Math.round(compactSolidBox.x),
      y: Math.round(compactSolidBox.y),
      w: Math.round(compactSolidBox.width),
      h: Math.round(compactSolidBox.height),
    }),
  );
  assert.ok(compactCenter.max <= 1, `compact center stayed sharp (${compactCenter.max})`);
  assert.ok(compactRightEdge.mean > 5, `compact right blur rendered (${compactRightEdge.mean})`);
  assert.ok(compactSolidDelta.max <= 1, `compact 240x20 solid color stayed clean (${compactSolidDelta.max})`);

  await page.locator("#hframe").evaluate((el) => el.setAttribute("dir", "ltr"));
  await page.locator("#h").evaluate((el) => {
    el.parentElement.style.width = "";
    el.style.width = "";
    el.firstElementChild.style.width = "";
    el.scrollLeft = 0;
  });
  await page.waitForTimeout(100);
  const hBox = await page.locator("#h").boundingBox();
  httpAssetRequests = 0;
  let cdpScrollRequests = 0;
  cdp.on("Network.requestWillBeSent", () => {
    cdpScrollRequests++;
  });
  const scrollFrames = [];
  cdp.on("Page.screencastFrame", async ({ data, sessionId }) => {
    scrollFrames.push(Buffer.from(data, "base64"));
    await cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
  });
  await cdp.send("Page.startScreencast", { format: "png", everyNthFrame: 1 });
  await page.waitForTimeout(60);
  for (let i = 0; i < 24; i++) {
    await cdp.send("Input.dispatchMouseEvent", {
      type: "mouseWheel",
      x: Math.round(hBox.x + 110),
      y: Math.round(hBox.y + 70),
      deltaX: 1,
      deltaY: 0,
    });
    await page.waitForTimeout(16);
  }
  await page.waitForTimeout(100);
  await cdp.send("Page.stopScreencast");
  assert.equal(httpAssetRequests, 0, "slow scroll under no-store must trigger 0 HTTP asset requests");
  assert.equal(cdpScrollRequests, 0, "slow scroll under no-store must trigger 0 browser requests");
  assert.ok(scrollFrames.length > 0, "expected screencast frames during slow scroll");
  const states = scrollFrames.map((buf) => {
    const png = PNG.sync.read(buf);
    let maxWhite = 0;
    const x0 = Math.round(hBox.x + 4);
    const x1 = Math.round(hBox.x + 16);
    const y0 = Math.round(hBox.y + 20);
    const y1 = Math.round(hBox.y + 120);
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const v = png.data[(y * png.width + x) * 4];
        if (v > maxWhite) maxWhite = v;
      }
    }
    return maxWhite > 220 ? "S" : "B";
  });
  const flips = states.slice(1).filter((state, i) => state !== states[i]).length;
  assert.ok(
    states[0] === "S" && states.at(-1) === "B" && flips === 1,
    `precompiled slow scroll must transition once without flicker (flips=${flips}: ${states.join("")})`,
  );

  console.log("Precompiled filter-bank browser verification\nPASS  vertical, horizontal LTR/RTL, modes, pixels, no-store slow scroll, and pseudo-timeline fallback");
} finally {
  await browser.close();
  server.close();
}
