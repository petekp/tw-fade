import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));

const SHIPPED_DOCS = pkg.files.filter((entry) => entry.endsWith(".md"));
const LINK_CHECKED_DOCS = [...new Set([...SHIPPED_DOCS, "demo/README.md"])];
const HISTORICAL_DOCS = new Set([
  "MIGRATING.md",
  "CHANGELOG.md",
  "docs/migrate-0.7-inventory.md",
  "docs/migrate-0.7-apply.md",
]);
const CURRENT_DOCS = LINK_CHECKED_DOCS.filter((doc) => !HISTORICAL_DOCS.has(doc));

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
    {
      pattern: /main\s+examples\s+use\s+standard\s+blur|Progressive\s+blur\s+remains\s+selectable\s+in\s+Advanced/i,
      reason: "the floating toolbar Progressive toggle controls all examples and stays synced with Advanced",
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

test("demo hero agent prompt stays aligned with package.json and AGENTS.md", () => {
  const repoMatch = String(pkg.repository?.url ?? "").match(
    /github\.com\/([^/]+\/[^/.]+)(?:\.git)?$/i,
  );
  assert.ok(repoMatch, "package.json repository.url must point to a GitHub repo");
  const expectedGuideUrl = `https://github.com/${repoMatch[1]}/blob/main/AGENTS.md`;

  assert.ok(
    pkg.files.includes("AGENTS.md") && fs.existsSync(path.join(root, "AGENTS.md")),
    "AGENTS.md must exist and be listed in package.json files",
  );

  const extractPrompt = (relPath) => {
    const html = fs.readFileSync(path.join(root, relPath), "utf8");
    const match = html.match(/<template\s+data-agent-prompt>([\s\S]*?)<\/template>/);
    assert.ok(match, `${relPath} must define <template data-agent-prompt>`);
    return match[1].trim();
  };

  const templatePrompt = extractPrompt("demo/index.template.html");
  const builtPrompt = extractPrompt("demo/index.html");
  assert.equal(
    builtPrompt,
    templatePrompt,
    "demo/index.html hero prompt drifted from demo/index.template.html; run `npm run build:demo`",
  );
  assert.ok(
    templatePrompt.includes(expectedGuideUrl),
    `demo/index.template.html agent prompt must link ${expectedGuideUrl}`,
  );
  assert.match(
    templatePrompt,
    /scroll containers[\s\S]*fade[\s\S]*blur[\s\S]*both[\s\S]*standard or progressive/i,
    "hero agent prompt must ask for containers, effect choice, and standard vs progressive blur",
  );

  const agentsMd = fs.readFileSync(path.join(root, "AGENTS.md"), "utf8");
  const agentsAnchors = collectAnchors(agentsMd);
  for (const requiredSection of [
    "find-the-scroll-container",
    "choose-the-effect",
    "verify-the-app",
  ]) {
    assert.ok(
      agentsAnchors.has(requiredSection),
      `AGENTS.md must keep section #${requiredSection} referenced by the hero prompt and docs`,
    );
  }
  assert.match(
    agentsMd,
    /standard or progressive blur/i,
    "AGENTS.md must ask about standard or progressive blur to match the hero agent prompt",
  );
});
