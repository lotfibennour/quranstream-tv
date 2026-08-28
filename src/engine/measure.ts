import type { Measurer } from './lines.js';

/**
 * Browser text measurement, backed by a canvas 2D context.
 *
 * Split out of lines.ts so that module stays DOM-free and can be reused by the
 * server-side renderer, which measures with Skia instead. The packing logic is
 * shared; only the measurement backend differs.
 */
export function createMeasurer(fontCss: string): Measurer {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  ctx.font = fontCss;
  return (text: string) => ctx.measureText(text).width;
}
