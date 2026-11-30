/** Validated progressive blur options for `renderFadeBlur`. */
export interface ProgressiveBlurOptions {
  /** Validated stop count (`2` through `12`, retained for configuration compatibility). Defaults to `8`. */
  stops?: number;
  /** Validated easing curve name (retained for configuration compatibility). Defaults to `"smoothstep"`. */
  easing?: "smoothstep" | "linear";
}

/** Input options for building one GPU-composited blurred scroll container. */
export interface FadeBlurOptions {
  /** Trusted HTML for one native scroll element (`div`, `section`, `article`, `aside`, `main`, `nav`, `ul`, or `ol`). */
  scrollerHtml: string;
  /** Optional stable seed so deterministic CSS class names remain unchanged across builds when inner HTML changes. */
  key?: string;
  /** Maximum blur radius in nominal CSS pixels (`>= 0`). Defaults to `3`. */
  strength?: number;
  /** Standard blur (`false`) or 5-layer progressive edge ramp (`true` or options object). Defaults to `false`. */
  progressive?: boolean | ProgressiveBlurOptions;
  /** Frame utility/styling classes, such as `"card fade-y fade-blur-y"`. Defaults to `"fade-blur-y"`. */
  className?: string;
  /** Fraction of viewport width/height occupied by each edge band (`> 0` and `< 0.5`). Defaults to `0.2`. */
  size?: number;
  /** Equal rounded frame corners in CSS pixels (`>= 0`). Defaults to `0`. */
  cornerRadius?: number;
  /** Frame HTML attributes (`id`, `dir`, `aria-*`, `data-*`). Pass `dir: "ltr" | "rtl"` for horizontal or `dir="auto"` layouts. */
  attributes?: Record<string, string>;
  /** Validated legacy compatibility option retained for caller convenience (`assets` is always empty). Defaults to `"./tw-fade-assets/"`. */
  assetBase?: string;
}

/** HTML wrapper and scoped CSS emitted by `renderFadeBlur` (`assets` is always empty). */
export interface FadeBlurOutput {
  html: string;
  css: string;
  assets: Array<{
    fileName: string;
    contentType: "image/png";
    data: Uint8Array;
  }>;
}

/** Generate frame HTML and scoped compositor-overlay CSS for one scroller. */
export function renderFadeBlur(options: FadeBlurOptions): FadeBlurOutput;
