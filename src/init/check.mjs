import fs from "node:fs/promises";
import path from "node:path";
import { parse } from "parse5";
import { normalizeConfig, profileClass } from "./config.mjs";
import {
  isNamedProfileClass,
  isProfileClass,
  isStrengthClass,
} from "./blur-classes.mjs";
import {
  root,
  hash,
  configName,
  viteConfigFiles,
  walkHtml,
  read,
  readOptionalFile,
  projectConfiguration,
} from "./fs-utils.mjs";

async function hasDirectPlugin() {
  for (const file of viteConfigFiles) {
    const content = await readOptionalFile(path.join(root, file));
    if (content !== null && /['"]tw-fade\/vite['"]/.test(content)) return true;
  }
  return false;
}

async function readSetup() {
  const configText = await read(configName);
  if (configText !== null) {
    return { mode: "config", config: normalizeConfig(JSON.parse(configText)) };
  }
  try {
    return { mode: "init-default", config: await projectConfiguration() };
  } catch (error) {
    if (await hasDirectPlugin()) return { mode: "direct-plugin" };
    return { error };
  }
}

async function collectOutput(distRoot) {
  const html = [];
  const manifests = [];
  async function visit(current) {
    const entries = await fs.readdir(current, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name === "node_modules" || entry.name.startsWith(".git"))
        continue;
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) await visit(full);
      if (!entry.isFile()) continue;
      if (entry.name.endsWith(".html")) html.push(full);
      if (
        entry.name === "tw-fade-manifest.json" ||
        full === path.join(distRoot, "tw-fade/manifest.json")
      ) {
        manifests.push(full);
      }
    }
  }
  await visit(distRoot);
  return { html: html.sort(), manifests: manifests.sort() };
}

function profileList(config) {
  return Object.entries(config.profiles).map(([name, profile]) => ({
    name,
    className: profileClass(name, profile),
    ...profile,
  }));
}

async function readManifest(file) {
  const data = JSON.parse(await fs.readFile(file, "utf8"));
  const vite = path.basename(file) === "manifest.json";
  const digest = vite
    ? /^blur-([a-f0-9]{16})\.css$/.exec(data?.stylesheet)?.[1]
    : data?.files?.["blur.css"];
  const validBase =
    data?.base === undefined ||
    (typeof data.base === "string" && /^\/(?!\/)/.test(data.base));
  const validStylesheet = vite
    ? typeof data?.stylesheet === "string" && Boolean(digest) && validBase
    : data?.format === "tw-fade-precompiled-v1" &&
      typeof digest === "string" && /^[a-f0-9]{64}$/.test(digest);
  const validProfiles =
    Array.isArray(data?.profiles) &&
    data.profiles.length > 0 &&
    data.profiles.every(
      (item) =>
        typeof item?.name === "string" &&
        ["x", "y"].includes(item.axis) &&
        item.className === profileClass(item.name, item),
    );
  if (!validStylesheet || !validProfiles) {
    throw new Error(
      `Invalid tw-fade manifest at ${file}. Rebuild the blur CSS.`,
    );
  }
  return {
    vite,
    digest,
    base: vite ? data.base : undefined,
    css: path.join(path.dirname(file), vite ? data.stylesheet : "blur.css"),
    profiles: data.profiles,
  };
}

const getAttr = (node, name) =>
  node.attrs?.find((attr) => attr.name === name)?.value;
const classTokens = (node) =>
  (getAttr(node, "class") ?? "").split(/\s+/).filter(Boolean);

const elementChildren = (node) =>
  (node.childNodes ?? []).filter((child) => child.tagName);

const backdropFilterClass =
  /(?:^|:)(?:backdrop-(?:blur|brightness|contrast|filter|grayscale|hue-rotate|invert|opacity|saturate|sepia)(?!-none$)(?:-\S+)?|\[(?:-webkit-)?backdrop-filter:(?!none\])[^\]]+\])$/;
const willChangeFilterClass =
  /(?:^|:)(?:will-change-\[[^\]]*filter[^\]]*\]|\[will-change:[^\]]*filter[^\]]*\])$/;
const backdropFilterStyle =
  /(?:^|;)\s*(?:-webkit-)?backdrop-filter\s*:\s*(?!none\b)[^;\s]/i;
const willChangeFilterStyle = /(?:^|;)\s*will-change\s*:[^;]*filter/i;
const partialRoundedClass =
  /(?:^|:)!?rounded-(?:t|r|b|l|s|e|tl|tr|br|bl|ss|se|ee|es)(?:-|$|!)/;
const cornerArbitraryClass =
  /(?:^|:)!?\[border-(?:top-left|top-right|bottom-right|bottom-left|start-start|start-end|end-end|end-start)-radius:[^\]]+\]!?$/i;
const radiusArbitraryClass =
  /(?:^|:)!?(?:rounded-\[([^\]]+)\]|\[(?:border-radius|--fade-blur-corner-radius):([^\]]+)\])!?$/i;
const physicalCornerProps = new Set([
  "border-top-left-radius",
  "border-top-right-radius",
  "border-bottom-right-radius",
  "border-bottom-left-radius",
]);
const logicalCornerProps = new Set([
  "border-start-start-radius",
  "border-start-end-radius",
  "border-end-end-radius",
  "border-end-start-radius",
]);

function splitTopLevel(value, onSlash) {
  const parts = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < value.length; i += 1) {
    const ch = value[i];
    if (ch === "(") depth += 1;
    else if (ch === ")" && depth > 0) depth -= 1;
    else if (depth === 0 && (onSlash ? ch === "/" : /\s/.test(ch))) {
      const part = value.slice(start, i).trim();
      if (part) parts.push(part);
      start = i + 1;
    }
  }
  const tail = value.slice(start).trim();
  if (tail) parts.push(tail);
  return parts;
}

function isUnequalRadiusValue(rawValue, fromArbitraryClass) {
  let value = rawValue.replace(/\s*!important\s*$/i, "").trim();
  if (fromArbitraryClass) {
    value = value.replace(/(?<!\\)_/g, " ").replace(/\\_/g, "_").trim();
  }
  if (!value) return false;
  const slashParts = splitTopLevel(value, true);
  if (slashParts.length > 2) return true;
  if (slashParts.length === 2) {
    const horizontal = splitTopLevel(slashParts[0], false);
    const vertical = splitTopLevel(slashParts[1], false);
    const all = [...horizontal, ...vertical].map((token) => token.toLowerCase());
    return all.length === 0 || new Set(all).size > 1;
  }
  const tokens = splitTopLevel(slashParts[0], false).map((token) =>
    token.toLowerCase(),
  );
  return tokens.length > 1 && new Set(tokens).size > 1;
}

function hasUnequalCornerSet(corners) {
  if (!corners.size) return false;
  if (corners.size !== 4) return true;
  const values = [...corners.values()];
  if (values.some((value) => isUnequalRadiusValue(value, false))) return true;
  return new Set(values.map((value) => value.toLowerCase())).size > 1;
}

function hasUnequalFrameCorners(frame) {
  for (const token of classTokens(frame)) {
    if (partialRoundedClass.test(token) || cornerArbitraryClass.test(token)) {
      return true;
    }
    const arbitrary = radiusArbitraryClass.exec(token);
    if (arbitrary && isUnequalRadiusValue(arbitrary[1] ?? arbitrary[2], true)) {
      return true;
    }
  }
  const style = getAttr(frame, "style") ?? "";
  if (!style) return false;
  const physical = new Map();
  const logical = new Map();
  for (const declaration of style.split(";")) {
    const colon = declaration.indexOf(":");
    if (colon === -1) continue;
    const prop = declaration.slice(0, colon).trim().toLowerCase();
    const value = declaration
      .slice(colon + 1)
      .replace(/\s*!important\s*$/i, "")
      .trim();
    if (!value) continue;
    if (prop === "border-radius" || prop === "--fade-blur-corner-radius") {
      if (isUnequalRadiusValue(value, false)) return true;
    } else if (physicalCornerProps.has(prop)) {
      physical.set(prop, value);
    } else if (logicalCornerProps.has(prop)) {
      logical.set(prop, value);
    }
  }
  return hasUnequalCornerSet(physical) || hasUnequalCornerSet(logical);
}

function checkFrameCorners(frame, report) {
  if (hasUnequalFrameCorners(frame)) {
    report(
      "Keep all four corners of .fade-blur-frame equal (Chrome breaks the blur mask on unequal or elliptical corners). Use one --fade-blur-corner-radius, or clip an outer wrapper with overflow-hidden to round only some corners.",
    );
  }
}

function hasFilterThatDisablesBlur(frame) {
  const style = getAttr(frame, "style") ?? "";
  return (
    classTokens(frame).some(
      (name) =>
        backdropFilterClass.test(name) || willChangeFilterClass.test(name),
    ) ||
    backdropFilterStyle.test(style) ||
    willChangeFilterStyle.test(style)
  );
}

function checkSurface(surface, report) {
  const frame = surface.parentNode;
  const isFirstInFrame =
    classTokens(frame).includes("fade-blur-frame") &&
    elementChildren(frame)[0] === surface;
  if (!isFirstInFrame) {
    report(
      "Put .fade-blur-surface on its own element, first inside .fade-blur-frame.",
    );
    return;
  }
  if (hasFilterThatDisablesBlur(frame)) {
    report(
      "Remove will-change: filter and backdrop-filter from the .fade-blur-frame around .fade-blur-surface. They can leave the scrolled content sharp. Put glass styles on the surface.",
    );
  }
}

function checkLayers(frame, warn) {
  const count = elementChildren(frame).filter((child) =>
    classTokens(child).includes("fade-blur-layer"),
  ).length;
  if (count !== 0 && count !== 4) {
    warn(
      `Five-layer progressive blur needs exactly four .fade-blur-layer elements inside .fade-blur-frame. Found ${count}, so they have no effect.`,
    );
  }
}

function checkScroller(scroller, profiles, report) {
  const frame = scroller.parentNode;
  const children = elementChildren(frame);
  const hasSurface = classTokens(children[0]).includes("fade-blur-surface");
  const isScrollChild =
    classTokens(frame).includes("fade-blur-frame") &&
    children[hasSurface ? 1 : 0] === scroller;
  if (!isScrollChild) {
    report(
      "Place .fade-blur-scroll first inside .fade-blur-frame, after any .fade-blur-surface.",
    );
  }

  const misplaced = classTokens(frame).find(isProfileClass);
  if (misplaced)
    report(`Move .${misplaced} from the frame to .fade-blur-scroll.`);

  const strength = [...classTokens(frame), ...classTokens(scroller)].find(
    isStrengthClass,
  );
  if (strength) {
    report(
      `Remove .${strength}. It has no effect on precompiled blur. Set strength in the blur profile.`,
    );
  }

  const selected = [...new Set(classTokens(scroller).filter(isProfileClass))];
  if (selected.length > 1) {
    report(
      `Use one blur profile on .fade-blur-scroll. Found ${selected.join(", ")}.`,
    );
  }
  for (const name of selected) {
    const profile = profiles.find((item) => item.className === name);
    if (!profile && profiles.length) {
      const available = profiles.map((item) => item.className).join(", ");
      report(`Unknown blur profile .${name}. Available classes: ${available}.`);
    }
    const horizontal = name === "fade-blur-x" || profile?.axis === "x";
    const dir = getAttr(frame, "dir")?.toLowerCase();
    if (horizontal && dir !== "ltr" && dir !== "rtl") {
      report(
        `horizontal blur profile .${name} requires an explicit dir="ltr" or dir="rtl" attribute on .fade-blur-frame`,
      );
    }
  }
}

function resolveStylesheet(distRoot, file, url) {
  if (!url || /^(?:[a-z]+:|\/\/)/i.test(url)) return null;
  const target = url.startsWith("/")
    ? path.join(distRoot, url.slice(1))
    : path.resolve(path.dirname(file), url);
  return target.startsWith(distRoot + path.sep) ? target : null;
}

async function checkPage(file, distRoot, manifests, result) {
  const page = path.relative(distRoot, file);
  const report = (message) => result.errors.push(`${page}: ${message}`);
  const warn = (message) => result.warnings.push(`${page}: ${message}`);
  const nodes = walkHtml(parse(await fs.readFile(file, "utf8")));
  const vite = manifests.find((manifest) => manifest.vite);
  const viteHref = vite && `${vite.base ?? "/"}tw-fade/${path.basename(vite.css)}`;
  const linked = new Set();
  let taggedLinks = 0;
  for (const node of nodes) {
    if (
      node.tagName !== "link" ||
      getAttr(node, "rel")?.toLowerCase() !== "stylesheet"
    )
      continue;
    const tagged = getAttr(node, "data-tw-fade-css") !== undefined;
    const href = getAttr(node, "href") ?? "";
    const isBlurLink = /(?:^|\/)blur(?:-[a-f0-9]{16})?\.css(?:[?#]|$)/.test(
      href,
    );
    if (!tagged && !isBlurLink) continue;
    const url = href.trim().split(/[?#]/)[0];
    const matchesVite = vite && (vite.base === undefined
      ? /^\/(?!\/)/.test(url) && url.endsWith(viteHref)
      : url === viteHref);
    if (tagged) taggedLinks++;
    if (vite && tagged && !matchesVite) {
      report(`Expected data-tw-fade-css to link to ${viteHref}.`);
      continue;
    }
    const target = matchesVite ? vite.css : resolveStylesheet(distRoot, file, url);
    const isGenerated = manifests.some((item) => item.css === target);
    if (vite && !tagged && !isGenerated) continue;
    if (!target || !(await fs.stat(target).catch(() => null))?.isFile()) {
      result.missingAssets.push(`${page} -> ${href || "(empty href)"}`);
      continue;
    }
    if (!isGenerated) continue;
    if (linked.has(target)) report(`Duplicate blur stylesheet link: ${href}`);
    linked.add(target);
  }

  if (vite && taggedLinks !== 1) {
    report(
      'Expected exactly one <link rel="stylesheet" data-tw-fade-css> from tw-fade/vite.',
    );
  }
  const linkedProfiles = manifests
    .filter((item) => linked.has(item.css))
    .flatMap((item) => item.profiles);
  const profiles = linkedProfiles.length ? linkedProfiles : result.profiles;
  const profileClasses = new Set(result.profiles.map((item) => item.className));
  let needsCss = Boolean(vite);
  for (const node of nodes) {
    if (!node.tagName) continue;
    const classes = classTokens(node);
    if (classes.includes("fade-blur-frame")) {
      checkLayers(node, warn);
      checkFrameCorners(node, report);
    }
    if (classes.includes("fade-blur-surface")) checkSurface(node, report);
    if (classes.includes("fade-blur-scroll")) {
      needsCss = true;
      checkScroller(node, profiles, report);
      continue;
    }
    const isFrameWithoutScroller =
      classes.includes("fade-blur-frame") &&
      !elementChildren(node).some((child) =>
        classTokens(child).includes("fade-blur-scroll"),
      );
    const misplaced = classes.some(
      (name) =>
        profileClasses.has(name) &&
        (!classes.includes("fade-blur-frame") ||
          (isFrameWithoutScroller && isNamedProfileClass(name))),
    );
    if (misplaced) {
      needsCss = true;
      report(
        "Put the blur profile on .fade-blur-scroll inside .fade-blur-frame.",
      );
    }
  }
  if (needsCss && !linked.size)
    report("missing precompiled blur stylesheet <link>");
}

async function checkOutput(dist, result) {
  const distRoot = path.resolve(root, dist);
  const stat = await fs.stat(distRoot).catch(() => null);
  if (!stat?.isDirectory()) {
    throw new Error(`Build output directory not found: ${dist}`);
  }
  const files = await collectOutput(distRoot);
  const manifests = await Promise.all(files.manifests.map(readManifest));
  const vite = manifests.find((item) => item.vite);
  if (!manifests.length) {
    throw new Error(
      `No tw-fade manifest found in ${dist}. Rebuild and check the output directory.`,
    );
  }
  result.mode ??= vite ? "vite-manifest" : "standalone-manifest";
  result.profiles = manifests.flatMap((item) => item.profiles);
  if (vite && vite.base === undefined) {
    result.warnings.push("This manifest omits the Vite base. Rebuild to verify the stylesheet URL prefix.");
  }
  for (const { css, digest } of manifests) {
    const asset = path.relative(distRoot, css);
    if (!(await fs.stat(css).catch(() => null))?.isFile()) {
      result.missingAssets.push(asset);
      continue;
    }
    const bytes = await fs.readFile(css);
    const matchesDigest = bytes.length > 0 && hash(bytes).startsWith(digest);
    if (!matchesDigest)
      result.errors.push(`${asset} does not match the generated CSS. Rebuild and check before any CSS post-processing.`);
  }
  if (!files.html.length && vite) {
    result.errors.push(`No HTML files found in ${dist}.`);
  }
  for (const file of files.html) {
    await checkPage(file, distRoot, manifests, result);
    result.checkedHtml++;
  }
}

export async function runCheck(values) {
  const result = {
    mode: null,
    profiles: [],
    checkedHtml: 0,
    missingAssets: [],
    warnings: [],
    errors: [],
  };
  try {
    const setup = await readSetup();
    result.mode = setup.mode ?? null;
    if (setup.config) {
      result.profiles = profileList(setup.config);
    }
    if (values.dist) {
      await checkOutput(values.dist, result);
    } else if (setup.error) {
      const file = path.join(root, "public/tw-fade/tw-fade-manifest.json");
      if (!(await fs.stat(file).catch(() => null))?.isFile()) throw setup.error;
      result.mode = "standalone-manifest";
      result.profiles = (await readManifest(file)).profiles;
    }
  } catch (error) {
    result.errors.push(error.message);
  }

  const { mode, profiles, checkedHtml, missingAssets, errors } = result;
  const ok = !errors.length && !missingAssets.length;
  const classes = profiles.map((p) => p.className);
  if (!values.json) {
    for (const warning of result.warnings) console.warn(warning);
  }
  if (values.json) {
    console.log(
      JSON.stringify(
        {
          ok,
          mode,
          profiles: profiles.map((p) => p.name),
          classes,
          checkedHtml,
          missingAssets,
          warnings: result.warnings,
          errors,
        },
        null,
        2,
      ),
    );
    if (!ok) process.exitCode = 1;
  } else if (!ok) {
    throw new Error(
      [
        ...errors,
        ...missingAssets.map((asset) => `Missing emitted asset: ${asset}`),
      ].join("; "),
    );
  } else if (values.dist) {
    const coverage = checkedHtml
      ? `Checked ${checkedHtml} HTML file(s) in ${values.dist}.`
      : "Checked assets only. Verify the stylesheet link and rendered frames in a browser.";
    console.log(`${coverage} Profiles: ${classes.join(", ")}.`);
  } else if (mode === "direct-plugin") {
    console.log(
      "Found a tw-fade/vite import. Build and run tw-fade check --dist <dir> to verify the emitted profiles.",
    );
  } else {
    console.log(
      `Found blur profiles: ${classes.join(", ")}. Use --dist <dir> to check the build.`,
    );
  }
}
