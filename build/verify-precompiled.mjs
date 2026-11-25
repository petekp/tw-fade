import assert from "node:assert/strict";
import { parseFragment } from "parse5";
import { chromium } from "playwright";
import { compileArtifacts } from "../src/init/artifacts.mjs";

const walk = (node) => [node, ...(node.childNodes ?? []).flatMap(walk)];
const getAttr = (node, name) =>
  node.attrs?.find((entry) => entry.name === name)?.value;

const artifacts = await compileArtifacts(
  {
    version: 1,
    profiles: {
      default: { axis: "y", strength: 6 },
      rail: { axis: "x", strength: 6, progressive: { stops: 4 } },
    },
  },
  { assetBase: "/tw-fade/" },
);

const nativeFloodMap = {};
for (const [fileName, content] of artifacts.files) {
  if (!/^native-[a-f0-9]{16}\.svg$/.test(fileName)) continue;
  const root = parseFragment(String(content)).childNodes[0];
  for (const filter of walk(root).filter((node) => node.tagName === "filter")) {
    const id = getAttr(filter, "id");
    const floods = walk(filter)
      .filter((node) => node.tagName === "feFlood" && getAttr(node, "flood-opacity") !== undefined)
      .map((node) => Number(getAttr(node, "flood-opacity")));
    nativeFloodMap[`${fileName}#${id}`] = floods;
  }
}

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

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 800, height: 340 } });
  await page.route("http://tw-fade.local/**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/") {
      return route.fulfill({ contentType: "text/html", body: html });
    }
    if (url.pathname.startsWith("/tw-fade/")) {
      const name = url.pathname.slice("/tw-fade/".length);
      const data = artifacts.files.get(name);
      if (data !== undefined) {
        const contentType = name.endsWith(".css")
          ? "text/css"
          : name.endsWith(".svg")
            ? "image/svg+xml"
            : name.endsWith(".png")
              ? "image/png"
              : "application/json";
        return route.fulfill({ contentType, body: Buffer.from(data) });
      }
    }
    return route.fulfill({ status: 404, body: "Not found" });
  });

  await page.goto("http://tw-fade.local/", { waitUntil: "load" });
  await page.waitForTimeout(120);

  const activeFloods = async (selector) => {
    const resolved = await page.locator(selector).evaluate((el) => {
      const filter = getComputedStyle(el).filter;
      const match = filter.match(
        /(?:\/tw-fade\/(native-[a-f0-9]{16}\.svg))?#(tw-bank-[a-z0-9-]+)/,
      );
      if (!match) return null;
      const [, svgFile, id] = match;
      const inlineId = id.replace(/-native$/, "");
      const node = document.getElementById(inlineId);
      const inlineFloods = node
        ? [...node.querySelectorAll("feFlood[flood-opacity]")].map((n) =>
            Number(n.getAttribute("flood-opacity")),
          )
        : null;
      return { svgFile: svgFile ?? null, id, inlineFloods };
    });
    if (!resolved) return null;
    if (resolved.svgFile) {
      const externalFloods = nativeFloodMap[`${resolved.svgFile}#${resolved.id}`];
      assert.ok(
        externalFloods,
        `missing ${resolved.svgFile}#${resolved.id} in compiled native SVG`,
      );
      assert.deepEqual(externalFloods, resolved.inlineFloods);
      return externalFloods;
    }
    return resolved.inlineFloods;
  };

  assert.deepEqual(await activeFloods("#v"), [0, 1], "vertical start: trailing only");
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

  console.log("Precompiled filter-bank browser verification\nPASS  vertical, horizontal LTR/RTL, modes, pixels, and pseudo-timeline fallback");
} finally {
  await browser.close();
}
