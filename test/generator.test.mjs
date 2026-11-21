import { test } from "node:test";
import assert from "node:assert/strict";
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
  assert.ok(result.css.length > 0);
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
