import fs from "node:fs/promises";
import path from "node:path";
import { parse } from "parse5";
import { compileArtifacts } from "./artifacts.mjs";
import { defaultConfig } from "./config.mjs";
import { walkHtml } from "./fs-utils.mjs";
export default function twFade(options) {
  let configFile,
    base,
    artifacts,
    generationError = null;
  async function generate() {
    const input = await fs.readFile(configFile, "utf8").catch((error) => {
      if (error.code === "ENOENT") return null;
      throw error;
    });
    if (input !== null && options !== undefined)
      throw new Error(
        "Use either tw-fade.config.json or twFade options, not both",
      );
    if (input !== null && Buffer.byteLength(input) > 32768)
      throw new Error("tw-fade configuration is too large");
    return compileArtifacts(
      input !== null ? JSON.parse(input) : (options ?? defaultConfig()),
      { base },
    );
  }
  return {
    name: "tw-fade",
    async configResolved(config) {
      if (config.build.ssr || !["spa", "mpa"].includes(config.appType))
        throw new Error(
          "tw-fade supports Vite client-side HTML apps only. For SSR frameworks (Next, Astro, SvelteKit, Nuxt), run `npx tw-fade generate --help` (docs/blur-without-vite.md) or use renderFadeBlur from `tw-fade/blur` (docs/blur-html-strings.md).",
        );
      if (
        config.plugins.filter((plugin) => plugin.name === "tw-fade").length !==
        1
      )
        throw new Error(
          "tw-fade is installed more than once. Remove the duplicate twFade() call or run `npx tw-fade init --undo`.",
        );
      if (!config.base.startsWith("/") || config.base.startsWith("//"))
        throw new Error(
          "tw-fade requires a same-origin absolute base path such as '/' or '/app/' (not './' or protocol-relative URLs).",
        );
      base = config.base;
      configFile = path.join(config.root, "tw-fade.config.json");
      if (
        config.publicDir &&
        (await fs
          .stat(path.join(config.publicDir, "tw-fade"))
          .catch(() => null))
      )
        throw new Error(
          "public/tw-fade already exists. Check what owns it before changing files. Keep standalone `tw-fade generate` without twFade(), or reserve this path for the plugin.",
        );
      artifacts = await generate();
    },
    configureServer(server) {
      server.watcher.add(configFile);
      let queue = Promise.resolve();
      const onChange = (file) => {
        if (path.resolve(file) !== configFile) return;
        queue = queue
          .then(async () => {
            const next = await generate();
            artifacts = next;
            generationError = null;
            server.ws.send({ type: "full-reload", path: "*" });
          })
          .catch((error) => {
            generationError = error;
            server.config.logger.error("[tw-fade] " + error.message);
            server.ws.send({
              type: "error",
              err: {
                message: "[tw-fade] " + error.message,
                stack: error.stack ?? "",
                id: configFile,
              },
            });
          });
      };
      for (const event of ["add", "change", "unlink"])
        server.watcher.on(event, onChange);
      server.httpServer?.once("close", () => {
        for (const event of ["add", "change", "unlink"])
          server.watcher.off(event, onChange);
      });
      server.middlewares.use((req, res, next) => {
        const pathname = new URL(req.url, "http://localhost").pathname;
        const prefix = [base + "tw-fade/", "/tw-fade/"].find((value) =>
          pathname.startsWith(value),
        );
        if (!prefix) return next();
        const file = pathname.slice(prefix.length),
          content = artifacts.files.get(file);
        if (content === undefined) return next();
        res.setHeader(
          "Content-Type",
          file.endsWith(".css") ? "text/css" : "application/json",
        );
        res.setHeader("Cache-Control", "no-store");
        res.end(content);
      });
    },
    transformIndexHtml: {
      order: "post",
      handler(html) {
        if (generationError) throw generationError;
        const duplicate = walkHtml(parse(html)).some((node) =>
          node.attrs?.some(
            (attr) =>
              attr.name === "data-tw-fade-css" ||
              (attr.name === "class" &&
                attr.value.split(/\s+/).includes("tw-fade-filter-bank")),
          ),
        );
        if (duplicate)
          throw new Error(
            "Remove manual tw-fade blur tags before using this integration",
          );
        return [
          {
            tag: "link",
            attrs: {
              rel: "stylesheet",
              href: base + "tw-fade/" + artifacts.cssFileName,
              "data-tw-fade-css": "",
            },
            injectTo: "head-prepend",
          },
        ];
      },
    },
    generateBundle() {
      for (const [fileName, source] of artifacts.files)
        this.emitFile({
          type: "asset",
          fileName: "tw-fade/" + fileName,
          source,
        });
    },
  };
}
