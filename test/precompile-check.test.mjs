import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { compileArtifacts } from "../src/init/artifacts.mjs";
import { renderFadeBlur } from "../src/blur/index.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const cli = path.join(root, "src/init/cli.mjs");
const execute = promisify(execFile);

test("tw-fade check --dist enforces explicit dir=\"ltr\"|\"rtl\" on horizontal blur frames", async (t) => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "tw-fade-check-dir-"));
  t.after(() => fs.rm(tmp, { recursive: true, force: true }));
  const configPath = path.join(tmp, "tw-fade.config.json");
  await fs.writeFile(
    configPath,
    JSON.stringify({
      version: 1,
      profiles: {
        default: { axis: "y", strength: 4 },
        rail: { axis: "x", strength: 4 },
      },
    }),
  );
  const outDir = path.join(tmp, "dist");
  await execute(
    process.execPath,
    [cli, "generate", "--config", configPath, "--out", outDir],
    { cwd: tmp },
  );

  for (const [label, frameAttr, profileClass] of [
    ["missing dir on named horizontal profile", "", "fade-blur-rail"],
    ["dir=\"auto\" on horizontal profile", ' dir="auto"', "fade-blur-rail"],
    ["missing dir on fade-blur-x", "", "fade-blur-x"],
  ]) {
    await fs.writeFile(
      path.join(outDir, "index.html"),
      `<!doctype html><html><head><link rel="stylesheet" href="./blur.css"></head><body><div${frameAttr} class="fade-blur-frame"><div class="fade-blur-scroll ${profileClass}"></div></div></body></html>`,
    );
    await assert.rejects(
      execute(process.execPath, [cli, "check", "--dist", outDir, "--json"], { cwd: tmp }),
      (err) => {
        const res = JSON.parse(err.stdout);
        assert.equal(res.ok, false, label);
        assert.ok(
          res.errors.some((msg) => msg.includes('dir="ltr"') && msg.includes(`.${profileClass}`)),
          `${label}: expected actionable dir error, got ${JSON.stringify(res.errors)}`,
        );
        return true;
      },
      label,
    );
  }

  for (const dirValue of ["ltr", "rtl", "RTL"]) {
    await fs.writeFile(
      path.join(outDir, "index.html"),
      `<!doctype html><html><head><link rel="stylesheet" href="./blur.css"></head><body><div dir="${dirValue}" class="fade-blur-frame"><div class="fade-blur-scroll fade-blur-rail"></div></div></body></html>`,
    );
    const okRun = await execute(process.execPath, [cli, "check", "--dist", outDir, "--json"], { cwd: tmp });
    assert.equal(JSON.parse(okRun.stdout).ok, true, `dir="${dirValue}" should pass`);
  }
});

test("check reports the built Vite profiles and requires the injected stylesheet on each entry", async (t) => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "tw-fade-entries-"));
  t.after(() => fs.rm(cwd, { recursive: true, force: true }));
  const assets = path.join(cwd, "dist/tw-fade");
  await fs.mkdir(assets, { recursive: true });
  await fs.writeFile(path.join(cwd, "vite.config.mjs"), "import twFade from 'tw-fade/vite'; export default { plugins: [twFade({version:1,profiles:{rail:{axis:'x'}}})] };");
  const { files, cssFileName } = await compileArtifacts(
    { version: 1, profiles: { rail: { axis: "x" } } },
    { base: "/app/" },
  );
  for (const [name, data] of files) await fs.writeFile(path.join(assets, name), data);
  const check = (...args) => execute(process.execPath, [cli, "check", "--json", ...args], { cwd });
  const beforeBuild = JSON.parse((await check()).stdout);
  assert.equal(beforeBuild.mode, "direct-plugin");
  assert.deepEqual(beforeBuild.classes, []);
  const checkBuild = () => check("--dist", "dist");
  await assert.rejects(checkBuild, (error) => JSON.parse(error.stdout).errors.some((message) => /No HTML/.test(message)));

  const link = `<link rel="stylesheet" href="/app/tw-fade/${cssFileName}" data-tw-fade-css>`;
  const entry = path.join(cwd, "dist/rail.html");
  const rail = '<div class="fade-blur-frame" dir="rtl"><div class="fade-blur-surface"></div><div class="fade-blur-scroll fade-blur-rail fade-blur-none-x"></div></div>';
  await fs.writeFile(path.join(cwd, "dist/index.html"), link + '<div id="root"></div>');
  await fs.writeFile(entry, link + rail + rail.replace("fade-blur-frame", "fade-blur-frame fade-blur-mask fade-x"));
  const built = JSON.parse((await checkBuild()).stdout);
  assert.deepEqual(built.profiles, ["rail"]);
  assert.deepEqual(built.classes, ["fade-blur-rail"]);
  assert.equal(built.checkedHtml, 2);

  for (const html of [
    link + link,
    link.replace("/app/", "/wrong/"),
    link.replace("/app/", "/"),
    link.replace("data-tw-fade-css", ""),
    link.replace(/href="[^"]+"/, 'href=""'),
    link.replace(cssFileName, "manifest.json"),
    link + rail.replace("fade-blur-rail", "fade-blur-x"),
    link + rail.replace("fade-blur-frame", "card"),
    link + rail.replace("fade-blur-rail", "").replace("fade-blur-frame", "fade-blur-frame fade-blur-rail"),
    link + rail.replace("fade-blur-surface", "header"),
  ]) {
    await fs.writeFile(entry, html);
    await assert.rejects(checkBuild, (error) => {
      const failure = JSON.parse(error.stdout);
      assert.equal(failure.ok, false);
      assert.ok(failure.errors.some((message) => message.includes("rail.html")));
      return true;
    });
  }
  await fs.writeFile(entry, link + rail);
  const legacy = JSON.parse(files.get("manifest.json"));
  delete legacy.base;
  await fs.writeFile(path.join(assets, "manifest.json"), JSON.stringify(legacy));
  const legacyBuild = JSON.parse((await checkBuild()).stdout);
  assert.equal(legacyBuild.ok, true);
  assert.match(legacyBuild.warnings.join(" "), /base/i);
  await fs.appendFile(path.join(assets, cssFileName), "body {}");
  await assert.rejects(checkBuild, (error) =>
    JSON.parse(error.stdout).errors.some((message) => message.includes(cssFileName)),
  );
});

test("check rejects changed standalone CSS and cannot verify a page from local settings alone", async (t) => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "tw-fade-integrity-"));
  t.after(() => fs.rm(cwd, { recursive: true, force: true }));
  const run = (...args) => execute(process.execPath, [cli, ...args], { cwd });
  await fs.writeFile(path.join(cwd, "tw-fade.config.json"), JSON.stringify({ version: 1, profiles: { default: {} } }));
  await run("generate");
  const assets = path.join(cwd, "public/tw-fade");
  await fs.writeFile(path.join(cwd, "public/index.html"), '<link rel="stylesheet" href="/tw-fade/blur.css">');
  const rejects = (dir, pattern) => assert.rejects(
    run("check", "--dist", dir, "--json"),
    (error) => JSON.parse(error.stdout).errors.some((message) => pattern.test(message)),
  );
  await fs.writeFile(path.join(assets, "blur.css"), "");
  await rejects("public", /blur\.css/);
  await rejects("public/tw-fade", /blur\.css/);
  await fs.writeFile(path.join(assets, "blur.css"), "h1{color:red}");
  await rejects("public", /blur\.css/);
  await fs.unlink(path.join(assets, "tw-fade-manifest.json"));
  await rejects("public", /manifest/i);
});

test("check resolves standalone profiles relative to the stylesheets each page loads", async (t) => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "tw-fade-site-"));
  t.after(() => fs.rm(cwd, { recursive: true, force: true }));
  const run = (...args) => execute(process.execPath, [cli, ...args], { cwd });
  await run("generate", "--axis", "x");
  const check = (dir) => run("check", "--dist", dir, "--json");
  const assets = JSON.parse((await check("public/tw-fade")).stdout);
  assert.equal(assets.checkedHtml, 0);
  assert.deepEqual(assets.classes, ["fade-blur-x"]);
  const entry = path.join(cwd, "public/index.html");
  const link = '<link rel="stylesheet" href="/tw-fade/blur.css">';
  const rail = '<div class="fade-blur-frame" dir="ltr"><div class="fade-blur-scroll fade-blur-x"></div></div>';
  await fs.writeFile(entry, link + rail);
  const site = JSON.parse((await check("public")).stdout);
  assert.equal(site.checkedHtml, 1);
  assert.deepEqual(site.missingAssets, []);

  await fs.mkdir(path.join(cwd, "public/posts"));
  const nested = path.join(cwd, "public/posts/index.html");
  await fs.writeFile(nested, link.replace("/tw-fade/", "../tw-fade/") + rail);
  assert.equal(JSON.parse((await check("public")).stdout).checkedHtml, 2);

  await run("generate", "--out", "public/list");
  await fs.writeFile(entry, link.replace("tw-fade", "list") + rail);
  await assert.rejects(() => check("public"), (error) =>
    JSON.parse(error.stdout).errors.some((message) => message.includes("fade-blur-x") && message.includes("fade-blur-y")),
  );
  await fs.writeFile(entry, link + rail.replace("fade-blur-x", ""));
  assert.equal(JSON.parse((await check("public")).stdout).ok, true);
});

test("check reports blur markup that would render without its effect", async (t) => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "tw-fade-structure-"));
  t.after(() => fs.rm(cwd, { recursive: true, force: true }));
  const run = (...args) => execute(process.execPath, [cli, ...args], { cwd });
  await fs.writeFile(
    path.join(cwd, "tw-fade.config.json"),
    JSON.stringify({ version: 1, profiles: { default: {}, reading: { progressive: true } } }),
  );
  await run("generate");
  const link = '<link rel="stylesheet" href="/tw-fade/blur.css">';
  const surface = '<div class="fade-blur-surface backdrop-blur-md"></div>';
  const scroller = '<div class="fade-blur-scroll fade-blur-reading"></div>';
  const layers = (count) => '<span class="fade-blur-layer"></span>'.repeat(count);
  const frame = (content, attributes = 'class="fade-blur-frame"') => `<div ${attributes}>${content}</div>`;
  const check = async (html) => {
    await fs.writeFile(path.join(cwd, "public/index.html"), link + html);
    const { stdout } = await run("check", "--dist", "public", "--json").catch((error) => error);
    return JSON.parse(stdout);
  };

  const generated = renderFadeBlur({
    className: "fade-blur-y",
    progressive: true,
    scrollerHtml: '<div style="overflow:auto;height:10rem">Text</div>',
  });
  for (const html of [
    frame(scroller, 'class="fade-blur-frame [will-change:filter]"'),
    frame(surface + scroller),
    frame(surface + scroller + layers(4), 'class="fade-blur-frame fade-blur-mask backdrop-blur-none"'),
    frame("<div></div>" + layers(4), 'class="fade-blur-frame fade-blur-y fade-blur-md"'),
    generated.html,
  ]) {
    const result = await check(html);
    assert.deepEqual([...result.errors, ...result.warnings], [], html);
  }

  const surfacePlacement = /Put \.fade-blur-surface on its own element/;
  const filterOnFrame = /Remove will-change: filter and backdrop-filter/;
  for (const [html, message] of [
    [frame(scroller + surface), surfacePlacement],
    [surface + frame(scroller), surfacePlacement],
    [frame(surface + scroller + surface), surfacePlacement],
    [frame(scroller, 'class="fade-blur-frame fade-blur-surface"'), surfacePlacement],
    [frame(surface + scroller, 'class="fade-blur-frame md:backdrop-blur-md"'), filterOnFrame],
    [frame(surface + scroller, 'class="fade-blur-frame will-change-[filter]"'), filterOnFrame],
    [frame(surface + scroller, 'class="fade-blur-frame" style="backdrop-filter: blur(12px)"'), filterOnFrame],
    [frame(surface + scroller, 'class="fade-blur-frame" style="color: red; will-change: filter"'), filterOnFrame],
    [frame(scroller.replace("fade-blur-reading", "fade-blur-reading fade-blur-md")), /Remove \.fade-blur-md/],
    [frame("<div></div>", 'class="fade-blur-frame fade-blur-reading"'), /Put the blur profile on \.fade-blur-scroll/],
  ]) {
    const { ok, errors } = await check(html);
    assert.equal(ok, false, html);
    assert.equal(errors.length, 1, `${html}: ${JSON.stringify(errors)}`);
    assert.match(errors[0], message);
  }

  const incomplete = await check(frame(scroller + layers(3)));
  assert.equal(incomplete.ok, true);
  assert.match(incomplete.warnings.join(), /exactly four \.fade-blur-layer.*Found 3/);
});

test("check rejects unequal or elliptical corner radii on .fade-blur-frame", async (t) => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "tw-fade-corners-"));
  t.after(() => fs.rm(cwd, { recursive: true, force: true }));
  const run = (...args) => execute(process.execPath, [cli, ...args], { cwd });
  await fs.writeFile(
    path.join(cwd, "tw-fade.config.json"),
    JSON.stringify({ version: 1, profiles: { default: {} } }),
  );
  await run("generate");
  const link = '<link rel="stylesheet" href="/tw-fade/blur.css">';
  const scroller = '<div class="fade-blur-scroll fade-blur-y"></div>';
  const frame = (attributes) =>
    `<div ${attributes}>${scroller}</div>`;
  const check = async (html) => {
    await fs.writeFile(path.join(cwd, "public/index.html"), link + html);
    const { stdout } = await run("check", "--dist", "public", "--json").catch(
      (error) => error,
    );
    return JSON.parse(stdout);
  };

  for (const attributes of [
    'class="fade-blur-frame"',
    'class="fade-blur-frame rounded-t-xl"',
    'class="fade-blur-frame rounded-t-xl rounded-b-xl"',
    'class="fade-blur-frame [--fade-blur-corner-radius:12px]"',
    'class="fade-blur-frame [--fade-blur-corner-radius:calc(1rem_/_2)]"',
    'class="fade-blur-frame md:[--fade-blur-corner-radius:12px_12px]"',
    'class="fade-blur-frame" style="border-radius: 12px / 12px"',
    'class="fade-blur-frame" style="border-radius: 0 0px"',
    'class="fade-blur-frame" style="--fade-blur-corner-radius: 1rem"',
    'class="fade-blur-frame [--fade-blur-corner-radius:12px_0]" style="--fade-blur-corner-radius: 12px"',
    'class="fade-blur-frame" style="border-top-left-radius: 8px; border-radius: 12px"',
    'class="fade-blur-frame" style="border-start-start-radius: 12px; border-start-end-radius: 12px; border-end-end-radius: 12px; border-end-start-radius: 12px"',
  ]) {
    const result = await check(frame(attributes));
    assert.deepEqual([...result.errors, ...result.warnings], [], attributes);
  }

  for (const attributes of [
    'class="fade-blur-frame [--fade-blur-corner-radius:12px_0]"',
    'class="fade-blur-frame md:[--fade-blur-corner-radius:0_0_12px_12px]"',
    'class="fade-blur-frame [--fade-blur-corner-radius:12px]" style="border-top-left-radius: 0"',
    'class="fade-blur-frame" style="--fade-blur-corner-radius: 12px 0"',
    'class="fade-blur-frame" style="border-radius: 12px 12px 0 0 !important"',
    'class="fade-blur-frame" style="border-radius: 16px / 8px"',
    'class="fade-blur-frame" style="border-radius: 12px; border-bottom-left-radius: 12px 8px"',
  ]) {
    const { ok, errors } = await check(frame(attributes));
    assert.equal(ok, false, attributes);
    assert.equal(errors.length, 1, `${attributes}: ${JSON.stringify(errors)}`);
    assert.match(errors[0], /four corners of \.fade-blur-frame the same radius/);
  }
});

test("check catches misplaced fade-blur-mask and scroller opacity classes under Blur-then-Fade", async (t) => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "tw-fade-mask-"));
  t.after(() => fs.rm(cwd, { recursive: true, force: true }));
  const run = (...args) => execute(process.execPath, [cli, ...args], { cwd });
  await fs.writeFile(
    path.join(cwd, "tw-fade.config.json"),
    JSON.stringify({ version: 1, profiles: { default: {} } }),
  );
  await run("generate");
  const link = '<link rel="stylesheet" href="/tw-fade/blur.css">';
  const check = async (html) => {
    await fs.writeFile(path.join(cwd, "public/index.html"), link + html);
    const { stdout } = await run("check", "--dist", "public", "--json").catch(
      (error) => error,
    );
    return JSON.parse(stdout);
  };

  for (const html of [
    '<div class="fade-blur-frame"><div class="fade-blur-scroll fade-blur-y fade-y"></div></div>',
    '<div class="fade-blur-frame fade-blur-mask fade-y"><div class="fade-blur-scroll fade-blur-y"></div></div>',
    '<div class="fade-blur-frame fade-blur-mask"><div class="fade-blur-scroll fade-blur-y fade-blur-none-y"></div></div>',
  ]) {
    const result = await check(html);
    assert.deepEqual([...result.errors, ...result.warnings], [], html);
  }

  for (const [html, pattern] of [
    [
      '<div class="fade-blur-frame"><div class="fade-blur-scroll fade-blur-y fade-blur-mask fade-y"></div></div>',
      /Move \.fade-blur-mask from \.fade-blur-scroll to \.fade-blur-frame/,
    ],
    [
      '<div class="fade-blur-frame fade-blur-mask"><div class="fade-blur-scroll fade-blur-y fade-y"></div></div>',
      /Move \.fade-y from \.fade-blur-scroll to \.fade-blur-frame when using \.fade-blur-mask/,
    ],
    [
      '<div class="fade-blur-frame fade-blur-mask"><div class="fade-blur-scroll fade-blur-y md:fade-top"></div></div>',
      /Move \.md:fade-top from \.fade-blur-scroll to \.fade-blur-frame when using \.fade-blur-mask/,
    ],
  ]) {
    const { ok, errors } = await check(html);
    assert.equal(ok, false, html);
    assert.equal(errors.length, 1, `${html}: ${JSON.stringify(errors)}`);
    assert.match(errors[0], pattern);
  }
});
