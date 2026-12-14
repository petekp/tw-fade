import fs from "node:fs/promises";
import path from "node:path";
import { parse } from "parse5";
import { normalizeConfig, profileClass } from "./config.mjs";
import { STRENGTH_BLUR_CLASSES, isProfileClass } from "./blur-classes.mjs";
import {
  root,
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
  const validStylesheet = vite
    ? /^blur-[a-f0-9]{16}\.css$/.test(data?.stylesheet)
    : data?.format === "tw-fade-precompiled-v1" && data.files?.["blur.css"];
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
    css: path.join(path.dirname(file), vite ? data.stylesheet : "blur.css"),
    profiles: data.profiles,
  };
}

const getAttr = (node, name) =>
  node.attrs?.find((attr) => attr.name === name)?.value;
const classTokens = (node) =>
  (getAttr(node, "class") ?? "").split(/\s+/).filter(Boolean);
const elementChildren = (node) =>
  (node?.childNodes ?? []).filter((child) => child.tagName);

const SURFACE_CONFLICT_CLASS_RE =
  /(?:^|:)(?:\[will-change:[^\]]*filter[^\]]*\]|will-change-\[[^\]]*filter[^\]]*\]|backdrop-blur(?:-(?!none$)\S+)?|\[(?:-webkit-)?backdrop-filter:(?!none\])[^\]]+\])$/;

function hasSurfaceFrameConflict(frame) {
  if (classTokens(frame).some((name) => SURFACE_CONFLICT_CLASS_RE.test(name))) {
    return true;
  }
  const style = getAttr(frame, "style") ?? "";
  return (
    /(?:^|;)\s*will-change\s*:[^;]*\bfilter\b/i.test(style) ||
    /(?:^|;)\s*(?:-webkit-)?backdrop-filter\s*:\s*(?!none\b|initial\b|unset\b|revert\b)[^;]+/i.test(
      style,
    )
  );
}

function checkFrame(frame, report) {
  const children = elementChildren(frame);
  const hasSurface =
    children.length > 0 &&
    classTokens(children[0]).includes("fade-blur-surface");
  if (hasSurface && hasSurfaceFrameConflict(frame)) {
    report(
      "Remove will-change: filter and backdrop-filter from .fade-blur-frame when using .fade-blur-surface; put glass styles on .fade-blur-surface.",
    );
  }
  const layerIndices = children.flatMap((child, index) =>
    classTokens(child).includes("fade-blur-layer") ? [index] : [],
  );
  if (layerIndices.length > 0) {
    if (layerIndices.length !== 4) {
      report(
        `Use exactly 4 .fade-blur-layer siblings inside .fade-blur-frame (found ${layerIndices.length}), or remove them for 2-layer progressive blur.`,
      );
    }
    const scrollIndex = children.findIndex((child) =>
      classTokens(child).includes("fade-blur-scroll"),
    );
    if (scrollIndex !== -1 && layerIndices.some((index) => index < scrollIndex)) {
      report(
        "Place .fade-blur-layer siblings after .fade-blur-scroll inside .fade-blur-frame.",
      );
    }
  }
}

function checkSurface(node, report) {
  const classes = classTokens(node);
  if (
    classes.includes("fade-blur-frame") ||
    classes.includes("fade-blur-scroll")
  ) {
    report(
      "Use .fade-blur-surface on its own first-child element inside .fade-blur-frame, not on .fade-blur-frame or .fade-blur-scroll.",
    );
    return;
  }
  const parent = node.parentNode;
  const siblings = elementChildren(parent);
  if (!classTokens(parent).includes("fade-blur-frame") || siblings[0] !== node) {
    report(
      "Place .fade-blur-surface as the first element child inside .fade-blur-frame, before .fade-blur-scroll.",
    );
  }
}

function checkLayer(node, report) {
  const classes = classTokens(node);
  if (
    classes.includes("fade-blur-frame") ||
    classes.includes("fade-blur-scroll") ||
    classes.includes("fade-blur-surface")
  ) {
    report(
      "Use .fade-blur-layer on empty sibling elements after .fade-blur-scroll inside .fade-blur-frame.",
    );
    return;
  }
  if (!classTokens(node.parentNode).includes("fade-blur-frame")) {
    report(
      "Place .fade-blur-layer directly inside .fade-blur-frame, after .fade-blur-scroll.",
    );
  }
}

function checkScroller(scroller, profiles, report) {
  const frame = scroller.parentNode;
  const children = elementChildren(frame);
  const hasSurface =
    children.length > 0 &&
    classTokens(children[0]).includes("fade-blur-surface");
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

  const strengthClass = classTokens(scroller).find((name) =>
    STRENGTH_BLUR_CLASSES.has(name),
  );
  if (strengthClass) {
    report(
      `Strength class .${strengthClass} is for stylesheet-only blur; set strength in your precompiled profile instead.`,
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

function resolveStylesheet(distRoot, file, href, vite) {
  const url = href.trim().split(/[?#]/)[0];
  if (!url || /^(?:[a-z]+:|\/\/)/i.test(url)) return null;
  if (vite && /^\/(?:[^/]+\/)*tw-fade\/blur-[a-f0-9]{16}\.css$/.test(url)) {
    return path.join(distRoot, "tw-fade", path.basename(url));
  }
  const target = url.startsWith("/")
    ? path.join(distRoot, url.slice(1))
    : path.resolve(path.dirname(file), url);
  return target.startsWith(distRoot + path.sep) ? target : null;
}

async function checkPage(file, distRoot, manifests, result) {
  const page = path.relative(distRoot, file);
  const report = (message) => result.errors.push(`${page}: ${message}`);
  const nodes = walkHtml(parse(await fs.readFile(file, "utf8")));
  const vite = manifests.find((manifest) => manifest.vite);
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
    const target = resolveStylesheet(distRoot, file, href, vite);
    const isGenerated = manifests.some((item) => item.css === target);
    if (tagged) taggedLinks++;
    if (vite && tagged && target !== vite.css) {
      report(
        `Expected data-tw-fade-css to link to tw-fade/${path.basename(vite.css)}.`,
      );
    }
    if (vite && !tagged && !isGenerated) continue;
    if (!target || !(await fs.stat(target).catch(() => null))?.isFile()) {
      result.missingAssets.push(`${page} -> ${href || "(empty href)"}`);
      continue;
    }
    if (manifests.length && !isGenerated) continue;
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
    if (classes.includes("fade-blur-frame")) checkFrame(node, report);
    if (classes.includes("fade-blur-surface")) checkSurface(node, report);
    if (classes.includes("fade-blur-layer")) checkLayer(node, report);
    if (classes.includes("fade-blur-scroll")) {
      needsCss = true;
      checkScroller(node, profiles, report);
      continue;
    }
    const isFrameWithScroller =
      classes.includes("fade-blur-frame") &&
      elementChildren(node).some((child) =>
        classTokens(child).includes("fade-blur-scroll"),
      );
    const misplaced =
      !isFrameWithScroller &&
      !classes.includes("tw-fade-generated") &&
      classes.some((name) => profileClasses.has(name));
    if (misplaced) {
      needsCss = true;
      report(
        "Put the blur profile on .fade-blur-scroll inside .fade-blur-frame.",
      );
    }
  }
  if (needsCss && !linked.size)
    report("missing precompiled blur stylesheet <link>");
  return linked.size > 0;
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
  if (!manifests.length && result.mode !== "config") {
    throw new Error(
      `No tw-fade manifest found in ${dist}. Rebuild and check the output directory.`,
    );
  }
  if (manifests.length) {
    result.mode ??= vite ? "vite-manifest" : "standalone-manifest";
    result.profiles = manifests.flatMap((item) => item.profiles);
  }
  for (const { css } of manifests) {
    if (!(await fs.stat(css).catch(() => null))?.isFile()) {
      result.missingAssets.push(path.relative(distRoot, css));
    }
  }
  if (!files.html.length && (vite || !manifests.length)) {
    result.errors.push(`No HTML files found in ${dist}.`);
  }
  let foundStylesheet = false;
  for (const file of files.html) {
    const linked = await checkPage(file, distRoot, manifests, result);
    if (linked) foundStylesheet = true;
    result.checkedHtml++;
  }
  if (!manifests.length && !foundStylesheet) {
    result.errors.push(
      `No tw-fade manifest or linked blur stylesheet found in ${dist}.`,
    );
  }
}

export async function runCheck(values) {
  const result = {
    mode: null,
    profiles: [],
    checkedHtml: 0,
    missingAssets: [],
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
