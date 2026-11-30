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

test("generated markup and styles can be served under a strict policy with zero PNG or SVG assets", () => {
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
  assert.deepEqual(result.assets, []);
  assert.equal(nodes.some((node) => node.tagName === "svg" || node.tagName === "filter" || node.tagName === "feImage"), false);
  assert.equal(/\.svg|data:image\/png/i.test(result.css), false);
  assert.ok(result.css.includes("--tw-band-strength:3px"));
  assert.ok(result.css.includes("--tw-band-size:20%"));
  assert.ok(result.css.includes("--tw-fade-blur-corner-radius:0px"));
  const layerNodes = (output) =>
    elements(parseFragment(output.html)).filter((node) =>
      (attribute(node, "class") ?? "").split(/\s+/).includes("fade-blur-layer"),
    );
  assert.equal(layerNodes(result).length, 0);
  const prog = renderFadeBlur({ scrollerHtml: "<div>Messages</div>", progressive: true });
  assert.equal(layerNodes(prog).length, 4);
  assert.ok(prog.css.includes("--tw-band-layer-display:contents"));
  const zero = renderFadeBlur({ scrollerHtml: "<div>Messages</div>", progressive: true, strength: 0 });
  assert.equal(layerNodes(zero).length, 0);
  assert.ok(zero.css.includes("backdrop-filter:none!important"));
});

test("separate instances have separate instance class identifiers", () => {
  const first = renderFadeBlur({ scrollerHtml: "<div></div>" });
  const second = renderFadeBlur({ scrollerHtml: "<div></div>" });
  const instanceClass = (output) =>
    attribute(parseFragment(output.html).childNodes[0], "class")
      .split(/\s+/)
      .find((name) => /^blur-[0-9a-f-]+$/.test(name));
  assert.ok(instanceClass(first));
  assert.ok(instanceClass(second));
  assert.notEqual(instanceClass(first), instanceClass(second));
  assert.deepEqual(first.assets, []);
  assert.deepEqual(second.assets, []);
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
  const highStrength = renderFadeBlur({
    scrollerHtml: "<div></div>",
    strength: 1000,
    progressive: true,
  });
  assert.ok(highStrength.css.includes("--tw-band-strength:1000px"));
});

test("key produces deterministic identifiers that stay stable across scroller edits and change across generated configuration changes", () => {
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

  const instanceId = (output) =>
    attribute(parseFragment(output.html).childNodes[0], "class")
      .split(/\s+/)
      .find((name) => /^blur-[a-f0-9]{16}$/.test(name));

  const baseId = instanceId(first);
  assert.match(baseId, /^blur-[a-f0-9]{16}$/);
  assert.equal(first.css.includes(`.${baseId}{`), true);

  const editedText = renderFadeBlur({
    key: "messages-list",
    scrollerHtml: '<div data-note="keep-me"><p>Updated message body</p></div>',
    strength: 6,
    cornerRadius: 12,
  });
  assert.equal(instanceId(editedText), baseId);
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
  ]) {
    const changed = renderFadeBlur({
      key: "messages-list",
      scrollerHtml: "<div>First message</div>",
      strength: 6,
      cornerRadius: 12,
      ...overrides,
    });
    assert.notEqual(instanceId(changed), baseId);
  }

  const withIdOne = renderFadeBlur({
    scrollerHtml: "<div>One</div>",
    attributes: { id: "shared-frame-id" },
  });
  const withIdTwo = renderFadeBlur({
    scrollerHtml: "<div>One</div>",
    attributes: { id: "shared-frame-id" },
  });
  const randomClass = (output) =>
    attribute(parseFragment(output.html).childNodes[0], "class")
      .split(/\s+/)
      .find((name) => /^blur-[a-f0-9-]+$/.test(name));
  assert.notEqual(randomClass(withIdOne), randomClass(withIdTwo));
});

test("renderFadeBlur validates key and normalized dir values", async () => {
  for (const badOptions of [
    { key: "" },
    { key: "   " },
    { key: 42 },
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
