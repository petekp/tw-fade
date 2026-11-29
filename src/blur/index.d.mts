/** Progressive multi-radius blur configuration for `renderFadeBlur`. */
export interface ProgressiveBlurOptions {
  /** Number of blur levels blended across the edge band (`2` through `12`). Defaults to `8`. */
  stops?: number;
  /** Easing curve across progressive blur levels. Defaults to `"smoothstep"`. */
  easing?: "smoothstep" | "linear";
}

/** Input options for building one isolated blurred scroll container. */
export interface FadeBlurOptions {
  /** Trusted HTML for one native scroll element (`div`, `section`, `article`, `aside`, `main`, `nav`, `ul`, or `ol`). */
  scrollerHtml: string;
  /** Optional stable seed so CSS class and SVG filter IDs remain deterministic across builds when inner HTML changes. */
  key?: string;
  /** Maximum blur radius in nominal CSS pixels (`>= 0`). Defaults to `3`. */
  strength?: number;
  /** Enable default 8-stop smoothstep progression (`true`) or customize `stops`/`easing`. Defaults to `false`. */
  progressive?: boolean | ProgressiveBlurOptions;
  /** Frame utility/styling classes, such as `"card fade-y fade-blur-y"`. Defaults to `"fade-blur-y"`. */
  className?: string;
  /** Fraction of viewport width/height occupied by each edge band (`> 0` and `< 0.5`). Defaults to `0.2`. */
  size?: number;
  /** Equal rounded frame corners in CSS pixels (`>= 0`). Defaults to `0`. */
  cornerRadius?: number;
  /** Frame HTML attributes (`id`, `dir`, `aria-*`, `data-*`). Pass `dir: "ltr" | "rtl"` for horizontal or `dir="auto"` layouts. */
  attributes?: Record<string, string>;
  /** Same-origin relative path, root path, or HTTPS URL ending in `/` where PNG masks are served. Defaults to `"./tw-fade-assets/"`. */
  assetBase?: string;
}

/** HTML wrapper, scoped CSS, and PNG mask assets emitted by `renderFadeBlur`. */
export interface FadeBlurOutput {
  html: string;
  css: string;
  assets: Array<{
    fileName: string;
    contentType: "image/png";
    data: Uint8Array;
  }>;
}

/** Generate isolated blur HTML, scoped CSS, and same-origin PNG masks for one scroller. */
export function renderFadeBlur(options: FadeBlurOptions): FadeBlurOutput;
