import fs from "node:fs/promises";
import path from "node:path";
import { parse } from "parse5";
import { defaultConfig, normalizeConfig } from "./config.mjs";
import { compileArtifacts } from "./artifacts.mjs";
import {
  root,
  configName,
  walkHtml,
  read,
  readOptionalFile,
  projectConfiguration,
} from "./fs-utils.mjs";

async function findDirectPluginConfig() {
  for (const file of [
    "vite.config.mjs",
    "vite.config.js",
    "vite.config.ts",
    "vite.config.mts",
    "vite.config.cjs",
    "vite.config.cts",
  ]) {
    const content = await readOptionalFile(path.join(root, file));
    if (content !== null && /['"]tw-fade\/vite['"]/.test(content)) {
      return { file, content };
    }
  }
  return null;
}

async function collectHtmlFiles(dir) {
  const results = [];
  async function visit(current, depth) {
    if (depth > 8) return;
    const entries = await fs.readdir(current, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name === "node_modules" || entry.name.startsWith(".git"))
        continue;
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) await visit(full, depth + 1);
      else if (entry.isFile() && entry.name.endsWith(".html"))
        results.push(full);
    }
  }
  await visit(dir, 0);
  return results.sort();
}

async function resolveDistAsset(
  distRoot,
  htmlDir,
  rawHref,
  appBasePrefix = null,
) {
  if (!rawHref || /^data:/i.test(rawHref) || /^https?:\/\//i.test(rawHref)) {
    return null;
  }
  const cleanHref = rawHref.split(/[?#]/)[0];
  const candidates = [];
  if (cleanHref.startsWith("/")) {
    candidates.push(path.join(distRoot, cleanHref.slice(1)));
    if (
      appBasePrefix &&
      appBasePrefix !== "/" &&
      cleanHref.startsWith(appBasePrefix)
    ) {
      candidates.push(path.join(distRoot, cleanHref.slice(appBasePrefix.length)));
    }
  } else {
    candidates.push(path.resolve(htmlDir, cleanHref));
  }
  for (const candidate of candidates) {
    if (!candidate.startsWith(distRoot + path.sep) && candidate !== distRoot)
      continue;
    const stat = await fs.stat(candidate).catch(() => null);
    if (stat?.isFile()) return candidate;
  }
  return false;
}

async function verifyDistOutput(distArg, manifestHint = null) {
  const distRoot = path.resolve(root, distArg);
  const stat = await fs.stat(distRoot).catch(() => null);
  if (!stat?.isDirectory()) {
    throw new Error(`Build output directory not found: ${distArg}`);
  }
  const viteManifestText = await readOptionalFile(
    path.join(distRoot, "tw-fade/manifest.json"),
  );
  const standaloneManifestText = await readOptionalFile(
    path.join(distRoot, "tw-fade-manifest.json"),
  );
  const manifest = viteManifestText
    ? {
        kind: "vite",
        prefix: "tw-fade",
        data: JSON.parse(viteManifestText),
      }
    : standaloneManifestText
      ? {
          kind: "standalone",
          prefix: "",
          data: JSON.parse(standaloneManifestText),
        }
      : manifestHint;

  const htmlFiles = await collectHtmlFiles(distRoot);
  const missingAssets = [];
  const duplicateFilterIds = [];
  const errors = [];

  if (manifest?.kind === "vite" && manifest.data?.stylesheet) {
    const cssPath = path.join(distRoot, "tw-fade", manifest.data.stylesheet);
    if (!(await fs.stat(cssPath).catch(() => null))?.isFile()) {
      missingAssets.push(`tw-fade/${manifest.data.stylesheet}`);
    }
  }
  if (manifest?.kind === "standalone" && manifest.data?.files) {
    for (const fileName of Object.keys(manifest.data.files)) {
      const p = path.join(distRoot, fileName);
      if (!(await fs.stat(p).catch(() => null))?.isFile()) {
        missingAssets.push(fileName);
      }
    }
  }

  for (const htmlFile of htmlFiles) {
    const htmlDir = path.dirname(htmlFile);
    const relHtml = path.relative(distRoot, htmlFile) || "index.html";
    const html = await fs.readFile(htmlFile, "utf8");
    const doc = parse(html);
    const nodes = walkHtml(doc);
    const getAttr = (node, name) =>
      node.attrs?.find((a) => a.name === name)?.value;

    const banks = nodes.filter(
      (n) =>
        n.tagName === "svg" &&
        (getAttr(n, "data-tw-fade-bank") !== undefined ||
          (getAttr(n, "class") ?? "")
            .split(/\s+/)
            .includes("tw-fade-filter-bank")),
    );
    const cssLinks = nodes.filter(
      (n) =>
        n.tagName === "link" &&
        getAttr(n, "rel") === "stylesheet" &&
        (getAttr(n, "data-tw-fade-css") !== undefined ||
          /(?:^|\/)(?:blur(?:-[a-f0-9]{16})?\.css)$/.test(
            (getAttr(n, "href") ?? "").split(/[?#]/)[0],
          )),
    );
    let appBasePrefix =
      manifest?.kind === "standalone" &&
      typeof manifest.data?.assetBase === "string" &&
      manifest.data.assetBase.startsWith("/")
        ? manifest.data.assetBase
        : null;
    if (!appBasePrefix) {
      for (const link of cssLinks) {
        const cleanCssHref = (getAttr(link, "href") ?? "").split(/[?#]/)[0];
        const match = cleanCssHref.match(
          /^(\/(?:[^/]+\/)*)tw-fade\/blur-[a-f0-9]{16}\.css$/,
        );
        if (match) {
          appBasePrefix = match[1];
          break;
        }
      }
    }
    const hasBlurClasses =
      /\bfade-blur-(?:frame|scroll|y|x|top|bottom|start|end)\b/.test(html);

    if (banks.length > 1) {
      errors.push(
        `${relHtml}: expected 1 tw-fade SVG bank, found ${banks.length}`,
      );
    }
    if ((hasBlurClasses || manifest) && banks.length === 0) {
      errors.push(`${relHtml}: missing .tw-fade-filter-bank SVG definitions`);
    }
    if ((hasBlurClasses || manifest?.kind === "vite") && cssLinks.length === 0) {
      errors.push(`${relHtml}: missing precompiled blur stylesheet <link>`);
    }

    for (const link of cssLinks) {
      const href = getAttr(link, "href");
      const found = await resolveDistAsset(
        distRoot,
        htmlDir,
        href,
        appBasePrefix,
      );
      if (found === false) missingAssets.push(`${relHtml} -> ${href}`);
    }

    const seenIds = new Set();
    for (const node of nodes) {
      if (node.tagName === "filter" || node.tagName === "metadata") {
        const id = getAttr(node, "id");
        if (id && (node.tagName === "filter" || id.startsWith("tw-bank-"))) {
          if (seenIds.has(id)) duplicateFilterIds.push(`${relHtml}#${id}`);
          seenIds.add(id);
        }
      }
      if (node.tagName === "feimage" || node.tagName === "feImage") {
        const href = getAttr(node, "href") ?? getAttr(node, "xlink:href");
        const found = await resolveDistAsset(
          distRoot,
          htmlDir,
          href,
          appBasePrefix,
        );
        if (found === false) missingAssets.push(`${relHtml} -> ${href}`);
      }
    }
  }

  if (htmlFiles.length === 0 && !manifest) {
    errors.push(`No HTML files or tw-fade manifest found in ${distArg}`);
  }

  return {
    checkedHtml: htmlFiles.length,
    missingAssets: [...new Set(missingAssets)],
    duplicateFilterIds: [...new Set(duplicateFilterIds)],
    errors,
  };
}

export async function runCheck(values) {
  let mode = null;
  let profiles = [];
  let manifestHint = null;
  try {
    const configText = await read(configName);
    if (configText !== null) {
      const config = normalizeConfig(JSON.parse(configText));
      const compiled = await compileArtifacts(config);
      mode = "config";
      profiles = compiled.profiles;
    } else {
      try {
        const config = await projectConfiguration();
        const compiled = await compileArtifacts(config);
        mode = "init-default";
        profiles = compiled.profiles;
      } catch (configError) {
        const direct = await findDirectPluginConfig();
        const standalonePaths = [
          ...(values.dist ? [path.resolve(root, values.dist)] : []),
          path.resolve(root, "public/tw-fade"),
        ];
        let standaloneFound = null;
        for (const candidateDir of standalonePaths) {
          const text = await readOptionalFile(
            path.join(candidateDir, "tw-fade-manifest.json"),
          );
          if (text !== null) {
            standaloneFound = { dir: candidateDir, data: JSON.parse(text) };
            break;
          }
        }
        if (direct) {
          mode = "direct-plugin";
          const defaultCompiled = await compileArtifacts(defaultConfig());
          profiles = defaultCompiled.profiles;
          manifestHint = null;
        } else if (standaloneFound) {
          mode = "standalone-manifest";
          profiles = standaloneFound.data.profiles ?? [];
          manifestHint = {
            kind: "standalone",
            prefix: "",
            data: standaloneFound.data,
          };
        } else {
          throw configError;
        }
      }
    }

    let distReport = {
      checkedHtml: 0,
      missingAssets: [],
      duplicateFilterIds: [],
      errors: [],
    };
    if (values.dist) {
      distReport = await verifyDistOutput(values.dist, manifestHint);
    }

    const ok =
      distReport.errors.length === 0 &&
      distReport.missingAssets.length === 0 &&
      distReport.duplicateFilterIds.length === 0;
    const classes =
      mode === "direct-plugin" && !profiles.length
        ? []
        : profiles.map((p) => p.className);

    if (values.json) {
      console.log(
        JSON.stringify(
          {
            ok,
            mode,
            profiles: profiles.map((p) => p.name).filter(Boolean),
            classes,
            ...distReport,
          },
          null,
          2,
        ),
      );
      if (!ok) process.exitCode = 1;
      return;
    }

    if (!ok) {
      const reasons = [
        ...distReport.errors,
        ...distReport.duplicateFilterIds.map((id) => `Duplicate filter id: ${id}`),
        ...distReport.missingAssets.map((a) => `Missing emitted asset: ${a}`),
      ];
      throw new Error(reasons.join("; "));
    }

    const distNote = values.dist
      ? ` Verified ${distReport.checkedHtml} HTML file(s) in ${values.dist}.`
      : "";
    if (mode === "direct-plugin") {
      console.log(
        `Valid direct tw-fade/vite setup.${distNote || " Run your Vite build and pass --dist <dir> to verify emitted assets."}`,
      );
    } else if (mode === "standalone-manifest") {
      console.log(
        `Valid standalone tw-fade generate setup (${classes.join(", ") || "configured"}).${distNote}`,
      );
    } else {
      console.log(
        `Valid file or installer-default configuration: ${classes.join(", ")}.${distNote || " Run your normal dev or build command to generate assets."}`,
      );
    }
  } catch (error) {
    if (values.json) {
      console.log(
        JSON.stringify(
          {
            ok: false,
            mode,
            profiles: profiles.map((p) => p.name).filter(Boolean),
            classes: profiles.map((p) => p.className).filter(Boolean),
            checkedHtml: 0,
            missingAssets: [],
            duplicateFilterIds: [],
            errors: [error.message],
          },
          null,
          2,
        ),
      );
      process.exitCode = 1;
      return;
    }
    throw error;
  }
}
