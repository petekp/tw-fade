const directions = new Set(["x", "y", "top", "bottom", "start", "end"]);
const strengths = new Set(["sm", "md", "lg"]);
const reserved = new Set([
  ...directions,
  ...strengths,
  "auto",
  "always",
  "none",
  "frame",
  "scroll",
  "layer",
  "surface",
  "mask",
  "constructor",
]);
const directionalMode = /^(?:auto|always|none)-(?:x|y|top|bottom|start|end)$/;
const prefix = "fade-blur-";
const suffixOf = (className) =>
  className.startsWith(prefix) ? className.slice(prefix.length) : "";

export const reservedProfileNames = Object.freeze([...reserved]);

export const isReservedProfileName = (name) =>
  reserved.has(name) || directionalMode.test(name);

export const isStrengthClass = (className) => strengths.has(suffixOf(className));

export function isNamedProfileClass(className) {
  const suffix = suffixOf(className);
  return suffix !== "" && !isReservedProfileName(suffix);
}

export const isProfileClass = (className) =>
  directions.has(suffixOf(className)) || isNamedProfileClass(className);
