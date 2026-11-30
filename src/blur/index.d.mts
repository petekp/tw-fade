/** Input options for building one GPU-composited blurred scroll container. */
export interface FadeBlurOptions {
  /** Trusted HTML for one native scroll element (`div`, `section`, `article`, `aside`, `main`, `nav`, `ul`, or `ol`). */
  scrollerHtml: string;
  /** Optional stable seed so deterministic CSS class names remain unchanged across builds when inner HTML changes. */
  key?: string;
  /** Maximum blur radius in nominal CSS pixels (`>= 0`). Defaults to `3`. */
  strength?: number;
  /** Standard single-tier blur (`false`) or 5-layer progressive edge ramp (`true`). Defaults to `false`. */
  progressive?: boolean;
  /** Frame utility/styling classes, such as `"card fade-y fade-blur-y"`. Defaults to `"fade-blur-y"`. */
  className?: string;
  /** Fraction of viewport width/height occupied by each edge band (`> 0` and `< 0.5`). Defaults to `0.2`. */
  size?: number;
  /** Equal rounded frame corners in CSS pixels (`>= 0`). Defaults to `0`. */
  cornerRadius?: number;
  /** Frame HTML attributes (`id`, `dir`, `aria-*`, `data-*`). Pass `dir: "ltr" | "rtl"` for horizontal or `dir="auto"` layouts. */
  attributes?: Record<string, string>;
}

/** Frame wrapper HTML and scoped CSS emitted by `renderFadeBlur`. */
export interface FadeBlurOutput {
  html: string;
  css: string;
}

/** Generate frame HTML and scoped compositor-overlay CSS for one scroller. */
export function renderFadeBlur(options: FadeBlurOptions): FadeBlurOutput;
