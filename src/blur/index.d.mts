export interface ProgressiveBlurOptions {
  stops?: number;
  easing?: "smoothstep" | "linear";
}

export interface FadeBlurOptions {
  scrollerHtml: string;
  key?: string;
  strength?: number;
  progressive?: boolean | ProgressiveBlurOptions;
  className?: string;
  size?: number;
  cornerRadius?: number;
  attributes?: Record<string, string>;
  assetBase?: string;
}

export interface FadeBlurOutput {
  html: string;
  css: string;
  assets: Array<{
    fileName: string;
    contentType: "image/png" | "image/svg+xml";
    data: Uint8Array;
  }>;
}

export function renderFadeBlur(options: FadeBlurOptions): FadeBlurOutput;
