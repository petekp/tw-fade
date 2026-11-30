import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { createRequire } from "node:module";
import { parseFragment, serialize } from "parse5";
import { renderFadeBlur } from "tw-fade/blur";

function elements(node) {
  return [node, ...(node.childNodes ?? []).flatMap(elements)];
}
function attribute(node, name) {
  return node.attrs?.find((attribute) => attribute.name === name)?.value;
}

test("generated markup preserves the native scroller and its accessible children", () => {
  const input =
    '<ul class="messages" aria-label="Messages" tabindex="0"><li><button type="button">Reply</button></li></ul>';
  const result = renderFadeBlur({ scrollerHtml: input });
  const frame = parseFragment(result.html).childNodes[0];
  const scroller = frame.childNodes[0];
  assert.equal(scroller.tagName, "ul");
  assert.equal(attribute(scroller, "aria-label"), "Messages");
  assert.equal(attribute(scroller, "tabindex"), "0");
  assert.ok(attribute(scroller, "class").split(" ").includes("messages"));
  assert.equal(
    serialize(scroller),
    '<li><button type="button">Reply</button></li>',
  );
});

test("generated styles and PNG masks can be served under a strict policy", () => {
  const result = renderFadeBlur({
    scrollerHtml: "<div>Messages</div>",
    assetBase: "/assets/blur/",
  });
  const nodes = elements(parseFragment(result.html));
  assert.equal(
    nodes.some(
      (node) =>
        attribute(node, "style") !== undefined || node.tagName === "script",
    ),
    false,
  );
  assert.ok(
    result.assets.length > 0 &&
      result.assets.every(
        (asset) => asset.contentType === "image/png" && asset.fileName.endsWith(".png"),
      ),
  );
  const images = nodes.filter((node) => node.tagName === "feImage");
  assert.ok(images.length > 0);
  for (const image of images) {
    const asset = result.assets.find(
      (asset) => "/assets/blur/" + asset.fileName === attribute(image, "href"),
    );
    assert.ok(asset);
    assert.equal(asset.contentType, "image/png");
    assert.deepEqual(
      [...asset.data.slice(0, 8)],
      [137, 80, 78, 71, 13, 10, 26, 10],
    );
  }
  const filters = nodes.filter((node) => node.tagName === "filter");
  const primaryId = attribute(filters[0], "id").replace(/-(?:geometry|native)$/, "");
  assert.equal(filters.length, 2);
  assert.ok(filters.some((node) => attribute(node, "id") === `${primaryId}-geometry`));
  assert.ok(filters.some((node) => attribute(node, "id") === `${primaryId}-native`));
  assert.equal(filters.some((node) => attribute(node, "id").endsWith("-source")), false);
  assert.equal(
    nodes.some((node) =>
      (node.attrs ?? []).some((entry) => entry.value.includes("calc(")),
    ),
    false,
  );
  assert.equal(result.css.includes(`--tw-blur-generated-native-filter:url(#${primaryId}-native)`), true);
  assert.equal(result.css.includes("--tw-blur-generated-convolve-filter"), false);
  assert.equal(result.css.includes("--tw-blur-generated-source"), false);
  assert.equal(/\.svg/i.test(result.css), false);
  assert.ok(result.css.length > 0);
  const layerNodes = (output) =>
    elements(parseFragment(output.html)).filter((node) =>
      (attribute(node, "class") ?? "").split(/\s+/).includes("fade-blur-layer"),
    );
  assert.equal(layerNodes(result).length, 0);
  assert.equal(
    layerNodes(renderFadeBlur({ scrollerHtml: "<div>Messages</div>", progressive: true })).length,
    4,
  );
  assert.equal(
    layerNodes(renderFadeBlur({ scrollerHtml: "<div>Messages</div>", progressive: true, strength: 0 })).length,
    0,
  );
});

test("separate instances have separate filter identifiers and shared asset filenames", () => {
  const first = renderFadeBlur({ scrollerHtml: "<div></div>" });
  const second = renderFadeBlur({ scrollerHtml: "<div></div>" });
  const ids = [first, second].flatMap((output) =>
    elements(parseFragment(output.html))
      .map((node) => attribute(node, "id"))
      .filter(Boolean),
  );
  assert.equal(ids.length, new Set(ids).size);
  assert.deepEqual(
    first.assets.map((asset) => asset.fileName),
    second.assets.map((asset) => asset.fileName),
  );
});

test("explicit direction overrides automatic direction on the frame and scroller", () => {
  assert.throws(
    () => renderFadeBlur({ scrollerHtml: '<div dir="auto">مرحبا</div>' }),
    /explicit|attributes.dir/,
  );
  const result = renderFadeBlur({
    scrollerHtml: '<div dir="auto">مرحبا</div>',
    attributes: { dir: "rtl" },
  });
  const frame = parseFragment(result.html).childNodes[0];
  assert.equal(attribute(frame, "dir"), "rtl");
  assert.equal(attribute(frame.childNodes[0], "dir"), undefined);
});

test("invalid sizing, progression, and geometry controls fail instead of silently changing the effect", () => {
  const invalid = [
    { size: 0 },
    { size: 0.5 },
    { size: "20%" },
    { strength: -1 },
    { strength: Infinity },
    { cornerRadius: -1 },
    { progressive: null },
    { progressive: { stops: 1 } },
    { progressive: { easing: "ease" } },
    { progressive: { step: 8 } },
    { className: "md:fade-size-lg" },
    { className: "fade-blur-[7px]" },
    { scrollerHtml: '<div class="hover:rounded-lg"></div>' },
    { scrollerHtml: "<div></div><div></div>" },
    { assetBase: "javascript:alert(1)/" },
  ];
  for (const options of invalid)
    assert.throws(
      () => renderFadeBlur({ scrollerHtml: "<div></div>", ...options }),
      TypeError,
    );
  assert.throws(
    () =>
      renderFadeBlur({
        scrollerHtml: "<div></div>",
        strength: 1000000,
        progressive: true,
      }),
    RangeError,
  );
});

test("key produces deterministic identifiers that stay stable across scroller edits and change across generated CSS or SVG changes", () => {
  const first = renderFadeBlur({
    key: "messages-list",
    scrollerHtml: '<div data-note="keep-me">First message</div>',
    strength: 6,
    cornerRadius: 12,
  });
  const repeat = renderFadeBlur({
    key: "messages-list",
    scrollerHtml: '<div data-note="keep-me">First message</div>',
    strength: 6,
    cornerRadius: 12,
  });
  assert.equal(first.html, repeat.html);
  assert.equal(first.css, repeat.css);
  assert.equal(first.html.includes("placeholder"), false);
  assert.equal(first.css.includes("placeholder"), false);

  const filterId = (output) =>
    elements(parseFragment(output.html))
      .find((node) => node.tagName === "filter")
      .attrs.find((entry) => entry.name === "id")
      .value.replace(/-(?:geometry|native)$/, "");

  const baseId = filterId(first);
  assert.match(baseId, /^blur-[a-f0-9]{16}$/);
  assert.equal(first.html.includes(`id="${baseId}-native"`), true);
  assert.equal(first.css.includes(`url(#${baseId}-native)`), true);
  assert.equal(first.html.includes("-source"), false);

  const editedText = renderFadeBlur({
    key: "messages-list",
    scrollerHtml: '<div data-note="keep-me"><p>Updated message body</p></div>',
    strength: 6,
    cornerRadius: 12,
  });
  assert.equal(filterId(editedText), baseId);
  assert.equal(editedText.css, first.css);
  const editedScroller = parseFragment(editedText.html).childNodes[0].childNodes[0];
  assert.equal(attribute(editedScroller, "data-note"), "keep-me");
  assert.equal(serialize(editedScroller), "<p>Updated message body</p>");

  for (const overrides of [
    { key: "other-list" },
    { strength: 8 },
    { size: 0.3 },
    { cornerRadius: 4 },
    { progressive: true },
    { assetBase: "/other-assets/" },
  ]) {
    const changed = renderFadeBlur({
      key: "messages-list",
      scrollerHtml: "<div>First message</div>",
      strength: 6,
      cornerRadius: 12,
      ...overrides,
    });
    assert.notEqual(filterId(changed), baseId);
  }

  const withIdOne = renderFadeBlur({
    scrollerHtml: "<div>One</div>",
    attributes: { id: "shared-frame-id" },
  });
  const withIdTwo = renderFadeBlur({
    scrollerHtml: "<div>One</div>",
    attributes: { id: "shared-frame-id" },
  });
  assert.notEqual(filterId(withIdOne), filterId(withIdTwo));
});

test("renderFadeBlur validates key, placeholder collisions, and normalized dir values", async () => {
  const placeholder = "blur-__tw_fade_placeholder__";
  for (const badOptions of [
    { key: "" },
    { key: "   " },
    { key: 42 },
    { key: placeholder },
    { key: "valid", scrollerHtml: `<div>${placeholder}</div>` },
    { key: "valid", className: `fade-blur-y ${placeholder}` },
    { key: "valid", assetBase: `/${placeholder}/` },
    { key: "valid", attributes: { "data-test": placeholder } },
    { scrollerHtml: '<div dir="invalid">Text</div>' },
    { scrollerHtml: '<div dir="">Text</div>' },
    { attributes: { dir: "invalid" } },
    { attributes: { dir: "" } },
  ]) {
    assert.throws(
      () => renderFadeBlur({ scrollerHtml: "<div>Text</div>", ...badOptions }),
      TypeError,
    );
  }

  assert.throws(
    () =>
      renderFadeBlur({
        scrollerHtml: '<div dir="ltr">Text</div>',
        attributes: { dir: "auto" },
      }),
    /Automatic direction is not supported reliably in Safari/,
  );

  const upperScroller = renderFadeBlur({
    scrollerHtml: '<div dir="RTL">مرحبا</div>',
  });
  const upperFrame = parseFragment(upperScroller.html).childNodes[0];
  assert.equal(attribute(upperFrame, "dir"), "rtl");
  assert.equal(attribute(upperFrame.childNodes[0], "dir"), "rtl");

  const upperAttr = renderFadeBlur({
    scrollerHtml: '<div dir="AUTO">مرحبا</div>',
    attributes: { dir: "LTR" },
  });
  const attrFrame = parseFragment(upperAttr.html).childNodes[0];
  assert.equal(attribute(attrFrame, "dir"), "ltr");
  assert.equal(attribute(attrFrame.childNodes[0], "dir"), undefined);

  const blurCss = await fs.readFile(new URL("../src/blur.css", import.meta.url), "utf8");
  assert.match(blurCss, /:where\(\.tw-fade-generated\)\s*\{\s*min-inline-size:\s*0;/);

  const cjsRequire = createRequire(import.meta.url);
  const cjsBlur = cjsRequire("tw-fade/blur");
  const cjsPresets = cjsRequire("tw-fade/presets");
  assert.equal(typeof cjsBlur.renderFadeBlur, "function");
  assert.equal(typeof cjsPresets.encodePreset, "function");
});
