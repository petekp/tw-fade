/** Configuration for one precompiled blur profile. */
export interface BlurProfile {
  /** Scroll axis (`"x"` or `"y"`). Horizontal profiles require an explicit `dir="ltr"` or `dir="rtl"` attribute on `.fade-blur-frame`. Defaults to `"y"`. */
  axis?: "x" | "y";
  /** Maximum blur radius in nominal CSS pixels (`>= 0`). Defaults to `3`. */
  strength?: number;
  /** Single-pass blur (`false`), default 8-stop progression (`true`), or custom `{ stops: 2..12 }`. Defaults to `false`. */
  progressive?: boolean | { stops?: number };
}

/** Top-level `tw-fade.config.json` and inline Vite plugin configuration (`version: 1`, 1 to 4 profiles). */
export interface BlurConfig {
  /** Optional JSON Schema URI. Stripped during normalization and preset encoding. */
  $schema?: string;
  version: 1;
  /** 1 to 4 named profiles. `"default"` compiles `.fade-blur-{axis}`; named profiles compile `.fade-blur-{name}`. */
  profiles: Record<string, BlurProfile>;
}

/** Validated profile with defaults materialized. */
export interface NormalizedBlurProfile {
  axis: "x" | "y";
  strength: number;
  progressive: false | { stops: number };
}

/** Validated configuration with sorted normalized profiles. */
export interface NormalizedBlurConfig {
  version: 1;
  profiles: Record<string, NormalizedBlurProfile>;
}

/** Validate and normalize a blur configuration object. */
export function normalizeConfig(input: unknown): NormalizedBlurConfig;
/** Return the default single-profile vertical `3px` configuration. */
export function defaultConfig(): NormalizedBlurConfig;
/** Encode a configuration into a portable `tf1....` preset string. */
export function encodePreset(config: BlurConfig): string;
/** Decode and validate a `tf1....` preset string. */
export function decodePreset(code: string): NormalizedBlurConfig;
/** Return the CSS selector class paired with `fade-blur-scroll` for a profile (`fade-blur-{axis}` or `fade-blur-{name}`). */
export function profileClass(
  name: string,
  profile: NormalizedBlurProfile,
): string;
