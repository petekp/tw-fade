import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const LINK_CHECKED_DOCS = [
  "README.md",
  "AGENTS.md",
  "MIGRATING.md",
  "docs/blur.md",
  "docs/blur-without-vite.md",
  "docs/blur-html-strings.md",
  "docs/utilities.md",
  "docs/stylesheet-blur.md",
  "demo/README.md",
  "CONTRIBUTING.md",
];

const CURRENT_DOCS = LINK_CHECKED_DOCS.filter((doc) => doc !== "MIGRATING.md");

function stripFencedCode(markdown) {
  return markdown.replace(/^```[\s\S]*?^```/gm, "");
}

function githubHeadingSlug(headingText) {
  return headingText
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, "")
    .replace(/\s+/g, "-");
}

function collectAnchors(markdown) {
  const anchors = new Set();
  const counts = new Map();
  const stripped = stripFencedCode(markdown);
  for (const match of stripped.matchAll(/^#{1,6}\s+(.+?)\s*$/gm)) {
    const base = githubHeadingSlug(match[1]);
    const seen = counts.get(base) ?? 0;
    counts.set(base, seen + 1);
    anchors.add(seen === 0 ? base : `${base}-${seen}`);
  }
  for (const match of stripped.matchAll(/<a\s+id="([^"]+)"/g)) {
    anchors.add(match[1]);
  }
  return anchors;
}

test("shipped and contributor markdown docs have no broken relative links or anchors", () => {
  const anchorCache = new Map();
  const getAnchors = (filePath) => {
    if (!anchorCache.has(filePath)) {
      anchorCache.set(filePath, collectAnchors(fs.readFileSync(filePath, "utf8")));
    }
    return anchorCache.get(filePath);
  };

  for (const relDoc of LINK_CHECKED_DOCS) {
    const absDoc = path.join(root, relDoc);
    const content = stripFencedCode(fs.readFileSync(absDoc, "utf8"));
    for (const match of content.matchAll(/!?\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
      const target = match[1];
      if (/^(?:https?:|mailto:)/.test(target)) continue;
      const [filePart, anchorPart] = target.split("#");
      const resolvedPath = filePart
        ? path.resolve(path.dirname(absDoc), filePart)
        : absDoc;
      assert.ok(
        fs.existsSync(resolvedPath),
        `${relDoc}: broken relative link target "${target}"`,
      );
      if (anchorPart && resolvedPath.endsWith(".md")) {
        const anchors = getAnchors(resolvedPath);
        assert.ok(
          anchors.has(anchorPart),
          `${relDoc}: broken heading anchor "${target}" (not found in ${path.relative(root, resolvedPath)})`,
        );
      }
    }
  }
});

test("current docs do not describe retired APIs or stale demo workflows", () => {
  const forbiddenClaims = [
    {
      pattern: /`assets`\s+is\s+also\s+returned|returns?\s+[^.\n]*\bassets\b[^.\n]*empty\s+array/i,
      reason: "renderFadeBlur no longer returns an `assets` field",
    },
    {
      pattern: /configurable\s+stop\s+count/i,
      reason: "progressive blur `stops` option was removed",
    },
    {
      pattern: /navigates\s+between\s+pre-generated\s+pages/i,
      reason: "the demo switches `data-blur-config` in place without navigating between pages",
    },
    {
      pattern: /`auto-\*`.*`always-\*`.*`none-\*`/,
      reason: "only `(auto|always|none)-(x|y|top|bottom|start|end)` and `constructor` are reserved; cite tw-fade.config.schema.json or the exact suffix pattern",
    },
    {
      pattern: /\b(?:fade-reveal|fade-range|fade-ramp|fade-opaque)\b/,
      reason: "retired pre-0.9 draft utility class",
    },
    {
      pattern: /inline script syntax ok/,
      reason: "demo/index.html forbids inline classic scripts (enforced by build/verify-demo-assets.mjs)",
    },
  ];

  const violations = [];
  for (const relDoc of CURRENT_DOCS) {
    const lines = fs.readFileSync(path.join(root, relDoc), "utf8").split("\n");
    for (let i = 0; i < lines.length; i += 1) {
      for (const { pattern, reason } of forbiddenClaims) {
        if (pattern.test(lines[i])) {
          violations.push(`${relDoc}:${i + 1}: ${reason}`);
        }
      }
    }
  }
  assert.deepEqual(violations, []);
});
