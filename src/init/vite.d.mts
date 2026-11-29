import type { Plugin } from "vite";
import type { BlurConfig, BlurProfile } from "./config.mjs";

export type { BlurConfig, BlurProfile };
/**
 * Vite build plugin for precompiled `tw-fade` edge blur in client-side `spa` and `mpa` HTML apps.
 * Reads `./tw-fade.config.json` automatically unless inline `options` are supplied (not both).
 */
export default function twFade(options?: BlurConfig): Plugin;
