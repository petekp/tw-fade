// Live sliders for the eased-curve feel knobs (?tune only; never rendered in
// the published demo without that query parameter).
function mountEasedCurveTuner(curve, config, markCurveGeometryDirty) {
  if (
    !new URLSearchParams(window.location.search).has("tune") ||
    document.querySelector(".eased-tuner")
  ) {
    return;
  }

  const defaults = { ...config };
  const fields = [
    {
      key: "lapDuration",
      label: "Lap duration",
      min: 1000,
      max: 8000,
      step: 50,
      rebuild: false,
      format: (value) => `${Math.round(value)} ms`,
    },
    {
      key: "downhillBoost",
      label: "Downhill boost",
      min: 0,
      max: 4,
      step: 0.1,
      rebuild: true,
      format: (value) => value.toFixed(1),
    },
    {
      key: "uphillDrag",
      label: "Uphill drag",
      min: 0,
      max: 4,
      step: 0.1,
      rebuild: true,
      format: (value) => value.toFixed(1),
    },
    {
      key: "minSpeed",
      label: "Min speed",
      min: 0.1,
      max: 1.5,
      step: 0.05,
      rebuild: true,
      format: (value) => value.toFixed(2),
    },
  ];

  if (!document.getElementById("eased-tuner-style")) {
    const style = document.createElement("style");
    style.id = "eased-tuner-style";
    style.textContent = `
.eased-tuner{position:fixed;right:16px;bottom:16px;z-index:2147483000;width:228px;
  padding:12px 14px 13px;border-radius:12px;border:1px solid rgba(255,255,255,.1);
  background:rgba(18,18,20,.86);backdrop-filter:blur(12px);
  -webkit-backdrop-filter:blur(12px);box-shadow:0 8px 30px rgba(0,0,0,.45);
  color:#e6e6e6;font:500 11px/1.4 ui-monospace,SFMono-Regular,Menlo,monospace}
.eased-tuner[data-collapsed="true"] .eased-tuner-body{display:none}
.eased-tuner-head{display:flex;align-items:center;justify-content:space-between;
  margin-bottom:10px}
.eased-tuner-title{letter-spacing:.04em;text-transform:uppercase;font-size:10px;
  color:#9b9b9b}
.eased-tuner-toggle{cursor:pointer;border:none;background:none;color:#9b9b9b;
  font:inherit;padding:0 4px;line-height:1}
.eased-tuner-row{margin-bottom:10px}
.eased-tuner-label{display:flex;justify-content:space-between;margin-bottom:5px}
.eased-tuner-label span:last-child{color:var(--demo-accent-text,#7dd3fc)}
.eased-tuner input[type=range]{width:100%;height:4px;-webkit-appearance:none;
  appearance:none;background:rgba(255,255,255,.14);border-radius:999px;outline:none;
  margin:0;cursor:pointer}
.eased-tuner input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;
  appearance:none;width:13px;height:13px;border-radius:50%;
  background:var(--demo-accent-text,#7dd3fc);border:none;
  box-shadow:0 0 0 3px rgba(125,211,252,.18)}
.eased-tuner input[type=range]::-moz-range-thumb{width:13px;height:13px;
  border-radius:50%;background:var(--demo-accent-text,#7dd3fc);border:none}
.eased-tuner-actions{display:flex;gap:8px;margin-top:12px}
.eased-tuner-btn{flex:1;cursor:pointer;border:1px solid rgba(255,255,255,.14);
  background:rgba(255,255,255,.04);color:#d4d4d4;font:inherit;padding:6px 0;
  border-radius:7px}
.eased-tuner-btn:hover{background:rgba(255,255,255,.09)}`;
    document.head.appendChild(style);
  }

  const panel = document.createElement("div");
  panel.className = "eased-tuner";
  const accent = getComputedStyle(curve)
    .getPropertyValue("--demo-accent-text")
    .trim();
  if (accent) panel.style.setProperty("--demo-accent-text", accent);

  const head = document.createElement("div");
  head.className = "eased-tuner-head";
  const title = document.createElement("span");
  title.className = "eased-tuner-title";
  title.textContent = "Eased gradient";
  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "eased-tuner-toggle";
  toggle.textContent = "–";
  toggle.addEventListener("click", () => {
    const collapsed = panel.dataset.collapsed === "true";
    panel.dataset.collapsed = collapsed ? "false" : "true";
    toggle.textContent = collapsed ? "–" : "+";
  });
  head.append(title, toggle);

  const body = document.createElement("div");
  body.className = "eased-tuner-body";
  const inputEls = {};
  const valueEls = {};

  for (const field of fields) {
    const row = document.createElement("div");
    row.className = "eased-tuner-row";

    const label = document.createElement("div");
    label.className = "eased-tuner-label";
    const name = document.createElement("span");
    name.textContent = field.label;
    const value = document.createElement("span");
    value.textContent = field.format(config[field.key]);
    label.append(name, value);

    const input = document.createElement("input");
    input.type = "range";
    input.min = String(field.min);
    input.max = String(field.max);
    input.step = String(field.step);
    input.value = String(config[field.key]);
    input.addEventListener("input", () => {
      const next = Number(input.value);
      config[field.key] = next;
      value.textContent = field.format(next);
      if (field.rebuild) markCurveGeometryDirty();
    });

    inputEls[field.key] = input;
    valueEls[field.key] = value;
    row.append(label, input);
    body.appendChild(row);
  }

  const syncControls = () => {
    for (const field of fields) {
      inputEls[field.key].value = String(config[field.key]);
      valueEls[field.key].textContent = field.format(config[field.key]);
    }
  };

  const actions = document.createElement("div");
  actions.className = "eased-tuner-actions";

  const copyBtn = document.createElement("button");
  copyBtn.type = "button";
  copyBtn.className = "eased-tuner-btn";
  copyBtn.textContent = "Copy values";
  copyBtn.addEventListener("click", async () => {
    const text = fields
      .map((field) => {
        const raw = config[field.key];
        const value =
          field.key === "lapDuration"
            ? Math.round(raw)
            : Math.round(raw * 100) / 100;
        return `    ${field.key}: ${value},`;
      })
      .join("\n");
    try {
      await navigator.clipboard.writeText(text);
      copyBtn.textContent = "Copied!";
    } catch {
      copyBtn.textContent = "Copy failed";
      window.prompt("Copy these values:", text);
    }
    window.setTimeout(() => {
      copyBtn.textContent = "Copy values";
    }, 1200);
  });

  const resetBtn = document.createElement("button");
  resetBtn.type = "button";
  resetBtn.className = "eased-tuner-btn";
  resetBtn.textContent = "Reset";
  resetBtn.addEventListener("click", () => {
    Object.assign(config, defaults);
    syncControls();
    markCurveGeometryDirty();
  });

  actions.append(copyBtn, resetBtn);
  body.appendChild(actions);
  panel.append(head, body);
  document.body.appendChild(panel);
}
