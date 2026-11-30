import assert from "node:assert/strict";

export async function verifyChromiumSlowScrollAndCompact({
  browser,
  browserName,
  progressive,
  base,
  appendCss,
  results,
  load,
  delta,
  PNG,
  renderFadeBlur,
}) {
  appendCss(
    ".slow-scroll-ink{width:1400px;height:260px;background:repeating-linear-gradient(0deg,transparent 0 6px,white 6px 12px,transparent 12px 20px)}",
  );
  const scrollMarkup = renderFadeBlur({
    progressive,
    strength: 6,
    cornerRadius: 20,
    className: `frame ${process.env.TW_FADE_WITH_FADE === "1" ? "fade-x" : ""} fade-blur-x`,
    scrollerHtml: '<div class="scroll"><div class="slow-scroll-ink"></div></div>',
  });
  const page = await browser.newPage({
    viewport: { width: 400, height: 350 },
    javaScriptEnabled: false,
  });
  const cdp = await page.context().newCDPSession(page);
  let svgRequests = 0;
  let scrollRequests = 0;
  let trackingScroll = false;
  await cdp.send("Network.enable");
  cdp.on("Network.requestWillBeSent", (event) => {
    if (/\.svg/i.test(event.request.url)) svgRequests++;
    if (trackingScroll) scrollRequests++;
  });
  const frames = [];
  cdp.on("Page.screencastFrame", async ({ data, sessionId }) => {
    frames.push(Buffer.from(data, "base64"));
    await cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
  });
  try {
    await load(page, base + '<div class="stage">' + scrollMarkup + "</div>");
    await page.waitForTimeout(160);
    assert.equal(svgRequests, 0, "generator must not request external SVG filters");
    const scrollBox = await page.locator(".scroll").boundingBox();
    trackingScroll = true;
    await cdp.send("Page.startScreencast", { format: "png", everyNthFrame: 1 });
    await page.waitForTimeout(60);
    for (let i = 0; i < 36; i++) {
      await cdp.send("Input.dispatchMouseEvent", {
        type: "mouseWheel",
        x: Math.round(scrollBox.x + 150),
        y: Math.round(scrollBox.y + 120),
        deltaX: 1,
        deltaY: 0,
      });
      await page.waitForTimeout(16);
    }
    await page.waitForTimeout(120);
    await cdp.send("Page.stopScreencast");
    trackingScroll = false;
    assert.equal(
      scrollRequests,
      0,
      "slow scroll under no-store must trigger 0 network requests",
    );
    assert.ok(
      frames.length > 0,
      "expected screencast frames during generator slow scroll",
    );
    const states = frames.map((buf) => {
      const png = PNG.sync.read(buf);
      let maxWhite = 0;
      const x0 = Math.round(scrollBox.x + 8);
      const x1 = Math.round(scrollBox.x + 24);
      const y0 = Math.round(scrollBox.y + 40);
      const y1 = Math.round(scrollBox.y + 200);
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const v = png.data[(y * png.width + x) * 4];
          if (v > maxWhite) maxWhite = v;
        }
      }
      return maxWhite > 220 ? "S" : "B";
    });
    const flips = states
      .slice(1)
      .filter((state, i) => state !== states[i]).length;
    assert.ok(
      states[0] === "S" && states.at(-1) === "B" && flips === 1,
      `slow scroll under no-store must transition once without flicker (flips=${flips}: ${states.join("")})`,
    );
    results.push({
      browser: browserName,
      slowScrollNoStore: true,
      frames: frames.length,
      flips,
    });
  } finally {
    await page.close();
  }
  appendCss(
    ".compact-frame{width:240px}.compact-20{height:20px}.compact-40{height:40px}.compact-100{height:100px}",
  );
  for (const dpr of [1, 2]) {
    for (const [label, heightClass, strength, kind, requireSolidZero] of [
      ["compact-240x20-stripe", "compact-20", 12, "stripe", false],
      ["compact-240x20-blue", "compact-20", 12, "blue", true],
      ["compact-240x40-stripe", "compact-40", 12, "stripe", false],
      ["compact-240x40-blue", "compact-40", 12, "blue", true],
      ["high-strength-240x100-stripe", "compact-100", 96, "stripe", false],
      ["high-strength-240x100-blue", "compact-100", 96, "blue", true],
      ["high-strength-240x100-alpha", "compact-100", 96, "alpha", true],
    ]) {
      const compactPage = await browser.newPage({
        viewport: { width: 320, height: 200 },
        deviceScaleFactor: dpr,
        javaScriptEnabled: false,
      });
      const compactMarkup = renderFadeBlur({
        progressive,
        strength,
        cornerRadius: 0,
        className: "frame compact-frame fade-blur-x fade-blur-always",
        scrollerHtml: `<div class="scroll ${heightClass}"><div class="ink ${kind}"></div></div>`,
      });
      try {
        await load(
          compactPage,
          base + '<div class="stage">' + compactMarkup + "</div>",
        );
        await compactPage.waitForTimeout(160);
        const box = await compactPage.locator(".scroll").boundingBox();
        const compactOn = PNG.sync.read(
          await compactPage.screenshot({ caret: "initial" }),
        );
        await compactPage
          .locator(".tw-fade-generated")
          .evaluate((node) => node.classList.add("disable-filter"));
        await compactPage.waitForTimeout(60);
        const compactOff = PNG.sync.read(
          await compactPage.screenshot({ caret: "initial" }),
        );
        if (requireSolidZero) {
          const solidDelta = delta(compactOn, compactOff, {
            x: Math.round((box.x + 60) * dpr),
            y: Math.round(box.y * dpr),
            w: Math.round((box.width - 120) * dpr),
            h: Math.round(box.height * dpr),
          });
          assert.ok(
            solidDelta.max <= 1,
            `${browserName} dpr=${dpr} ${label}: solid interior stays clean (${solidDelta.max})`,
          );
          results.push({ browser: browserName, dpr, label, solidDelta });
        } else {
          const rightDelta = delta(compactOn, compactOff, {
            x: Math.round((box.x + box.width - 28) * dpr),
            y: Math.round((box.y + 4) * dpr),
            w: 22 * dpr,
            h: Math.round((box.height - 8) * dpr),
          });
          const centerDelta = delta(compactOn, compactOff, {
            x: Math.round((box.x + 80) * dpr),
            y: Math.round((box.y + 4) * dpr),
            w: 80 * dpr,
            h: Math.round((box.height - 8) * dpr),
          });
          assert.ok(
            rightDelta.mean > 5 && rightDelta.max > 20,
            `${browserName} dpr=${dpr} ${label}: blurred edge active (mean=${rightDelta.mean}, max=${rightDelta.max})`,
          );
          assert.ok(
            centerDelta.max <= 1,
            `${browserName} dpr=${dpr} ${label}: center stays crisp (${centerDelta.max})`,
          );
          results.push({
            browser: browserName,
            dpr,
            label,
            rightDelta,
            centerDelta,
          });
        }
      } finally {
        await compactPage.close();
      }
    }
  }
}
