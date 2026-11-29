const reserved = new Set([
  "x",
  "y",
  "top",
  "bottom",
  "start",
  "end",
  "frame",
  "scroll",
  "layer",
  "none",
  "always",
  "auto",
  "sm",
  "md",
  "lg",
  "constructor",
]);
const object = (value) =>
  value !== null &&
  typeof value === "object" &&
  (Object.getPrototypeOf(value) === Object.prototype ||
    Object.getPrototypeOf(value) === null);
function keys(value, allowed, label) {
  if (!object(value)) throw new Error(`Invalid ${label} fields`);
  const unexpected = Object.keys(value).filter(
    (key) => !allowed.includes(key),
  );
  if (unexpected.length) {
    throw new Error(`Invalid ${label} fields: ${unexpected.join(", ")}`);
  }
}
export function normalizeConfig(input) {
  keys(input, ["$schema", "version", "profiles"], "configuration");
  if (input.$schema !== undefined && typeof input.$schema !== "string") {
    throw new Error("Expected $schema to be a string");
  }
  if (input.version !== 1 || !object(input.profiles))
    throw new Error("Expected configuration version 1 and named profiles");
  const entries = Object.entries(input.profiles).sort(([a], [b]) =>
    a.localeCompare(b),
  );
  if (entries.length < 1 || entries.length > 4)
    throw new Error("tw-fade supports 1–4 profiles");
  const profiles = Object.fromEntries(
    entries.map(([name, profile]) => {
      if (
        !/^[a-z][a-z0-9-]{0,31}$/.test(name) ||
        reserved.has(name) ||
        /^(auto|always|none)-(x|y|top|bottom|start|end)$/.test(name)
      )
        throw new Error(`Invalid or reserved profile name: ${name}`);
      keys(profile, ["axis", "strength", "progressive"], "profile");
      const axis = profile.axis === undefined ? "y" : profile.axis;
      const strength = profile.strength === undefined ? 3 : profile.strength;
      if (
        !["x", "y"].includes(axis) ||
        !Number.isFinite(strength) ||
        strength < 0
      )
        throw new Error(`Invalid axis or strength for ${name}`);
      let progressive = false;
      if (profile.progressive !== undefined && profile.progressive !== false) {
        const settings =
          profile.progressive === true ? {} : profile.progressive;
        keys(settings, ["stops"], "progressive");
        const stops = settings.stops === undefined ? 8 : settings.stops;
        if (!Number.isInteger(stops) || stops < 2 || stops > 12)
          throw new Error("Progressive stops must be an integer from 2 to 12");
        progressive = { stops };
      }
      return [name, { axis, strength, progressive }];
    }),
  );
  return { version: 1, profiles };
}
export const defaultConfig = () =>
  normalizeConfig({ version: 1, profiles: { default: {} } });
export function encodePreset(config) {
  return (
    "tf1." +
    btoa(JSON.stringify(normalizeConfig(config)))
      .replaceAll("+", "-")
      .replaceAll("/", "_")
      .replace(/=+$/, "")
  );
}
export function decodePreset(code) {
  if (
    typeof code !== "string" ||
    code.length > 4096 ||
    !/^tf1\.[A-Za-z0-9_-]+$/.test(code)
  )
    throw new Error("Invalid preset code");
  const encoded = code.slice(4);
  let value;
  try {
    value = JSON.parse(atob(encoded.replaceAll("-", "+").replaceAll("_", "/")));
  } catch {
    throw new Error("Preset code is not valid configuration data");
  }
  return normalizeConfig(value);
}
export function profileClass(name, profile) {
  return name === "default" ? `fade-blur-${profile.axis}` : `fade-blur-${name}`;
}
