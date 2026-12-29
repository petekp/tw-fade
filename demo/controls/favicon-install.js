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

function initInstallPrompt(container, index) {
  const button = container.querySelector("[data-copy-install]");
  const label = button.querySelector("[data-agent-prompt]");
  const icon = button.querySelector(".install-copy-icon-stack");
  const error = container.querySelector("[data-copy-install-error]");
  const fallback = container.querySelector("[data-agent-prompt-fallback]");
  const status = container.querySelector("[data-copy-install-status]");
  const prompt = label.textContent.trim();
  const animation = window.demoAnimations;
  const sweep = animation?.createCopySweep?.(
    button.querySelector("[data-install-sweep]"),
  );
  let resetTimer;
  let flashTimer;
  let iconSpring;

  label.id = `agent-prompt-${index}`;
  button.setAttribute("aria-describedby", label.id);

  function scaleIcon(scale, transition = animation?.spring.installIcon) {
    iconSpring?.stop();
    if (!animation || prefersReducedSurfaceMotion()) {
      icon.style.setProperty("--install-icon-stack-scale", String(scale));
      return;
    }
    iconSpring = animation.animate(
      icon,
      { "--install-icon-stack-scale": scale },
      transition,
    );
  }

  function releaseIcon() {
    scaleIcon(1);
  }

  function announce(message) {
    status.textContent = status.textContent === message ? message + "\u00a0" : message;
  }

  function showSuccess() {
    button.dataset.copied = "true";
    announce("Copied the agent prompt");
    if (prefersReducedSurfaceMotion()) return;
    sweep?.();
    scaleIcon(1, animation?.spring.installCheck);
    label.classList.add("is-flashing");
    window.clearTimeout(flashTimer);
    flashTimer = window.setTimeout(() => label.classList.remove("is-flashing"), 160);
  }

  button.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    button.setPointerCapture?.(event.pointerId);
    scaleIcon(0.84);
  });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture", "blur"]) {
    button.addEventListener(type, releaseIcon);
  }
  button.addEventListener("keydown", (event) => {
    const activatesButton = event.key === " " || event.key === "Enter";
    if (activatesButton && !event.repeat) scaleIcon(0.84);
  });
  button.addEventListener("keyup", (event) => {
    if (event.key === " " || event.key === "Enter") releaseIcon();
  });

  button.addEventListener("click", async () => {
    window.clearTimeout(resetTimer);
    try {
      await copyText(prompt);
    } catch {
      button.dataset.copied = "false";
      error.hidden = false;
      fallback.value = prompt;
      fallback.hidden = false;
      announce(error.textContent.trim());
      fallback.scrollIntoView({ block: "nearest" });
      return;
    }
    error.hidden = true;
    fallback.hidden = true;
    showSuccess();
    resetTimer = window.setTimeout(() => {
      button.dataset.copied = "false";
      status.textContent = "";
    }, 2000);
  });
}

document.querySelectorAll(".install-prompt").forEach(initInstallPrompt);
