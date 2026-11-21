function prefersReducedSurfaceMotion() {
  return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

function createThemedFaviconCells() {
  const cellSize = faviconSize / faviconCells;
  const cells = [];

  for (let y = 0; y < faviconCells; y++) {
    for (let x = 0; x < faviconCells; x++) {
      const diagonal = (x + y) / (2 * (faviconCells - 1));
      const value = Math.max(0, Math.min(1, (diagonal - 0.22) / 0.52));
      const threshold = (faviconBayer8[y % 8][x % 8] + 0.5) / 64;
      cells.push({
        className: value >= threshold ? "favicon-light" : "favicon-dark",
        x: (x * cellSize).toFixed(3),
        y: (y * cellSize).toFixed(3),
        size: cellSize.toFixed(3),
      });
    }
  }

  return cells;
}

function themeColor(propertyName, fallback) {
  const value = getComputedStyle(document.documentElement)
    .getPropertyValue(propertyName)
    .trim();
  return value || fallback;
}

// The theme tokens resolve to oklch / display-p3; normalize to a concrete sRGB
// string the 2D canvas always understands before painting.
function resolveColor(value, fallback) {
  const ctx = document.createElement("canvas").getContext("2d");
  ctx.fillStyle = fallback;
  ctx.fillStyle = value;
  return ctx.fillStyle;
}

// Paint the dither to a small canvas and return a PNG data URL. Chrome's
// favicon pipeline renders and refreshes PNG data URLs reliably; SVG data URLs
// are frequently ignored there (even valid ones that render fine in an <img>),
// which is why the tab icon never recolored. This is the canvas->PNG approach
// proven dynamic-favicon libraries rely on.
function renderThemedFaviconDataUrl() {
  const px = 64;
  const scale = px / faviconSize;
  const canvas = document.createElement("canvas");
  canvas.width = px;
  canvas.height = px;
  const ctx = canvas.getContext("2d");
  const background = resolveColor(
    themeColor("--demo-page-bg", "#020617"),
    "#020617",
  );
  const accent = resolveColor(
    themeColor("--demo-accent-text", "#f8fafc"),
    "#f8fafc",
  );

  ctx.fillStyle = background;
  ctx.fillRect(0, 0, px, px);
  ctx.fillStyle = accent;
  for (const cell of themedFaviconCells) {
    if (cell.className !== "favicon-light") continue;
    ctx.fillRect(
      Number(cell.x) * scale,
      Number(cell.y) * scale,
      Number(cell.size) * scale,
      Number(cell.size) * scale,
    );
  }
  return canvas.toDataURL("image/png");
}

function updateThemeFavicon() {
  if (!themeFaviconEnabled) return;
  const href = renderThemedFaviconDataUrl();
  // Remove every tab icon (the static .ico/.png fallbacks plus any prior
  // dynamic link) and install a single fresh one. A brand-new <link> is what
  // makes Chrome re-read the favicon, and clearing the competitors guarantees
  // this themed icon is the one it paints.
  for (const link of document.querySelectorAll('link[rel~="icon"]')) {
    link.remove();
  }
  const link = document.createElement("link");
  link.rel = "icon";
  link.type = "image/png";
  link.setAttribute("data-theme-favicon", "");
  link.href = href;
  document.head.appendChild(link);
}

function scheduleThemeFaviconUpdate() {
  if (!themeFaviconEnabled) return;
  if (window.requestAnimationFrame) {
    window.requestAnimationFrame(updateThemeFavicon);
    return;
  }
  updateThemeFavicon();
}

function setInstallIconStackScale(scale, animated = true, transition) {
  if (!installCopyIconStack) return;
  const animation = window.demoAnimations;
  installIconStackSpringControl?.stop?.();

  if (!animated || prefersReducedSurfaceMotion() || !animation?.animate) {
    installCopyIconStack.style.setProperty(
      "--install-icon-stack-scale",
      String(scale),
    );
    installIconStackSpringControl = null;
    return;
  }

  installIconStackSpringControl = animation.animate(
    installCopyIconStack,
    { "--install-icon-stack-scale": scale },
    transition ??
      animation.spring?.installIcon ?? {
        type: "spring",
        stiffness: 650,
        damping: 22,
        mass: 0.55,
        restDelta: 0.001,
      },
  );
}

function pressInstallCopyIcon() {
  setInstallIconStackScale(0.84, true);
}

function releaseInstallCopyIcon() {
  setInstallIconStackScale(1, true);
}

// On a successful copy: pop the checkmark up to ~1.5 (velocity-kicked spring)
// then let it settle back to 1.0 in one continuous bounce.
function bounceInstallCheckIcon() {
  setInstallIconStackScale(
    1,
    true,
    window.demoAnimations?.spring?.installCheck,
  );
}

function flashInstallCommand() {
  if (!installCommand) return;
  window.clearTimeout(installCommandFlashTimer);

  if (prefersReducedSurfaceMotion()) {
    installCommand.classList.remove("is-flashing");
    return;
  }

  installCommand.classList.add("is-flashing");
  installCommandFlashTimer = window.setTimeout(() => {
    installCommand.classList.remove("is-flashing");
  }, 160);
}

