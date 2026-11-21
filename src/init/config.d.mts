export interface BlurProfile {
  axis?: "x" | "y";
  strength?: number;
  progressive?: boolean | { stops?: number };
}
export interface BlurConfig {
  version: 1;
  profiles: Record<string, BlurProfile>;
}
export interface NormalizedBlurProfile {
  axis: "x" | "y";
  strength: number;
  progressive: false | { stops: number };
}
export interface NormalizedBlurConfig {
  version: 1;
  profiles: Record<string, NormalizedBlurProfile>;
}
export function normalizeConfig(input: unknown): NormalizedBlurConfig;
export function defaultConfig(): NormalizedBlurConfig;
export function encodePreset(config: BlurConfig): string;
export function decodePreset(code: string): NormalizedBlurConfig;
export function profileClass(
  name: string,
  profile: NormalizedBlurProfile,
): string;
