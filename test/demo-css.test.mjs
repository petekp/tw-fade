import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const STYLES_DIR = "demo/styles";

const stylesheets = fs
  .readdirSync(path.join(root, STYLES_DIR))
  .filter((name) => name.endsWith(".css"))
  .sort()
  .map((name) => ({
    file: `${STYLES_DIR}/${name}`,
    css: fs
      .readFileSync(path.join(root, STYLES_DIR, name), "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, " ")),
  }));

const lineAt = (css, index) => css.slice(0, index).split("\n").length;

function closingParen(css, openIndex) {
  let depth = 0;
  for (let index = openIndex; index < css.length; index += 1) {
    if (css[index] === "(") depth += 1;
    else if (css[index] === ")" && (depth -= 1) === 0) return index;
  }
  throw new Error(`Unclosed parenthesis at line ${lineAt(css, openIndex)}`);
}

function splitOutsideParens(text, separator) {
  const parts = [""];
  let depth = 0;
  for (const char of text) {
    if (char === "(") depth += 1;
    else if (char === ")") depth -= 1;
    if (depth === 0 && separator.test(char)) parts.push("");
    else parts[parts.length - 1] += char;
  }
  return parts.map((part) => part.trim()).filter(Boolean);
}

function hasVariablePercentage(mix) {
  const [, ...colors] = splitOutsideParens(mix.slice("color-mix(".length), /,/);
  return colors.some((color) => {
    const tokens = splitOutsideParens(color, /\s/);
    const computesFromVariable = tokens.some((token) => /^(?:calc|min|max|clamp)\(.*var\(--/s.test(token));
    const hasTwoVariables = tokens.length === 2 && !tokens.some((token) => /^[\d.]+%$/.test(token)) && color.includes("var(--");
    return computesFromVariable || hasTwoVariables;
  });
}

function parseRules({ file, css }) {
  const rules = [];
  const open = [];
  let start = 0;
  let parens = 0;
  const addDeclaration = (end) => {
    const text = css.slice(start, end);
    const colon = text.indexOf(":");
    if (colon === -1 || open.length === 0) return;
    const leading = text.length - text.trimStart().length;
    open.at(-1).declarations.push({
      property: text.slice(0, colon).trim(),
      value: text.slice(colon + 1).trim(),
      line: lineAt(css, start + leading),
    });
  };
  for (let index = 0; index < css.length; index += 1) {
    const char = css[index];
    if (char === "(") parens += 1;
    else if (char === ")") parens -= 1;
    if (parens > 0 || !"{};".includes(char)) continue;
    if (char === "{") {
      const prelude = css.slice(start, index).trim().replace(/\s+/g, " ");
      const rule = { file, prelude, parents: open.map((parent) => parent.prelude), declarations: [], line: lineAt(css, index) };
      rules.push(rule);
      open.push(rule);
    } else {
      addDeclaration(index);
      if (char === "}") open.pop();
    }
    start = index + 1;
  }
  return rules;
}

function animatedTargets(rule) {
  const keyframes = rule.parents.find((parent) => /^@(?:-webkit-)?keyframes\b/.test(parent));
  if (keyframes) return [{ target: keyframes, isBase: false }];
  if (rule.prelude.startsWith("@")) return [];
  const prelude = rule.prelude.replaceAll("&", rule.parents.findLast((parent) => !parent.startsWith("@")) ?? "&");
  return splitOutsideParens(prelude, /,/).flatMap((selector) => {
    const subject = selector.trim().split(/[\s>+~]+(?![^([]*[)\]])/).at(-1);
    const pseudoElement = subject.match(/::[\w-]+/)?.[0] ?? "";
    const classes = subject.replace(/\([^)]*\)|\[[^\]]*\]/g, "").match(/\.[\w-]+/g);
    const names = classes ?? subject.match(/\[[\w-]+/g)?.map((name) => `${name}]`) ?? [];
    return names.map((name) => ({ target: name + pseudoElement, isBase: selector.trim() === name + pseudoElement }));
  });
}

test("demo CSS never computes a color-mix() percentage from a custom property, which crashes WebKit", () => {
  const violations = [];
  for (const { file, css } of stylesheets) {
    for (const match of css.matchAll(/color-mix\(/g)) {
      const end = closingParen(css, match.index + "color-mix".length);
      if (hasVariablePercentage(css.slice(match.index, end))) {
        violations.push(
          `${file}:${lineAt(css, match.index)}: use a fixed percentage in color-mix(), and animate opacity instead`,
        );
      }
    }
  }
  assert.deepEqual(violations, []);
});

const isNoFilter = (value) => /^(?:none|initial|unset|revert|revert-layer)\b/.test(value ?? "");

test("demo CSS keyframes that blur set a filter at both ends", () => {
  const animations = new Map();
  for (const rule of stylesheets.flatMap(parseRules)) {
    const parent = rule.parents.at(-1) ?? "";
    if (!/^@(?:-webkit-)?keyframes\b/.test(parent)) continue;
    const animation = `${rule.file}: ${parent}`;
    animations.set(animation, [...(animations.get(animation) ?? []), rule]);
  }
  const violations = [];
  for (const [animation, frames] of animations) {
    const filterFrames = frames.filter((frame) => frame.declarations.some(({ property }) => property === "filter"));
    const blurs = filterFrames.some((frame) => frame.declarations.some(({ value }) => /\bblur\(/.test(value)));
    const setsEnd = (end) => filterFrames.some((frame) => frame.prelude.split(/\s*,\s*/).some((stop) => end.includes(stop)));
    if (blurs && !(setsEnd(["from", "0%"]) && setsEnd(["to", "100%"]))) {
      violations.push(`${animation} blurs, so set "filter: blur(0)" at whichever end has no blur`);
    }
  }
  assert.deepEqual(violations, []);
});

test("demo CSS never animates a blur to or from no filter, which crashes WebKit on Linux", () => {
  const targets = new Map();
  for (const rule of stylesheets.flatMap(parseRules)) {
    for (const { target, isBase } of animatedTargets(rule)) {
      const entry = targets.get(target) ?? { animates: target.startsWith("@"), blurs: false, unblurred: [], base: null };
      const filter = rule.declarations.findLast(({ property }) => property === "filter");
      entry.animates ||= rule.declarations.some(
        ({ property, value }) =>
          /^transition(?:-property)?$/.test(property) && /(?<![\w-])(?:filter|all)(?![\w-])/.test(value),
      );
      entry.blurs ||= /\bblur\(/.test(filter?.value ?? "");
      if (isNoFilter(filter?.value)) entry.unblurred.push(`${rule.file}:${filter.line}`);
      const isTopLevelBase = isBase && rule.parents.length === 0;
      if (isTopLevelBase) entry.base = { at: `${rule.file}:${rule.line}`, hasFilter: Boolean(filter) || entry.base?.hasFilter };
      targets.set(target, entry);
    }
  }
  const violations = [];
  for (const [target, { animates, blurs, unblurred, base }] of targets) {
    if (!animates || !blurs) continue;
    const places = base && !base.hasFilter ? [base.at, ...unblurred] : unblurred;
    for (const place of places) {
      violations.push(`${place}: ${target} animates a blur, so use "filter: blur(0)" where it has no blur`);
    }
  }
  assert.deepEqual(violations, []);
});
