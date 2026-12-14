export const DIRECTION_BLUR_SUFFIXES = [
  "x",
  "y",
  "top",
  "bottom",
  "start",
  "end",
];

export const STRUCTURAL_BLUR_SUFFIXES = [
  "frame",
  "scroll",
  "layer",
  "surface",
];

export const MODE_BLUR_SUFFIXES = ["none", "always", "auto"];

export const STRENGTH_BLUR_SUFFIXES = ["sm", "md", "lg"];

export const BLUR_MODE_SUFFIX_RE =
  /^(?:auto|always|none)-(?:x|y|top|bottom|start|end)$/;

export const RESERVED_PROFILE_NAMES = new Set([
  ...DIRECTION_BLUR_SUFFIXES,
  ...STRUCTURAL_BLUR_SUFFIXES,
  ...MODE_BLUR_SUFFIXES,
  ...STRENGTH_BLUR_SUFFIXES,
  "constructor",
]);

export const STRUCTURAL_BLUR_CLASSES = new Set(
  STRUCTURAL_BLUR_SUFFIXES.map((suffix) => `fade-blur-${suffix}`),
);

export const STRENGTH_BLUR_CLASSES = new Set(
  STRENGTH_BLUR_SUFFIXES.map((suffix) => `fade-blur-${suffix}`),
);

const NON_PROFILE_BLUR_CLASSES = new Set([
  ...STRUCTURAL_BLUR_CLASSES,
  ...STRENGTH_BLUR_CLASSES,
  ...MODE_BLUR_SUFFIXES.map((suffix) => `fade-blur-${suffix}`),
]);

export function isBlurModeClass(name) {
  if (!name.startsWith("fade-blur-")) return false;
  const suffix = name.slice("fade-blur-".length);
  return (
    MODE_BLUR_SUFFIXES.includes(suffix) || BLUR_MODE_SUFFIX_RE.test(suffix)
  );
}

export function isProfileClass(name) {
  if (!name.startsWith("fade-blur-")) return false;
  return !NON_PROFILE_BLUR_CLASSES.has(name) && !isBlurModeClass(name);
}
