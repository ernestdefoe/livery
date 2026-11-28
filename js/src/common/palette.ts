import { fromOklch, toOklch } from './colors';

export const SCHEMES = ['spread', 'analogous', 'complementary', 'triadic', 'tonal', 'random'] as const;
export type Scheme = (typeof SCHEMES)[number];

/** A small seeded generator, so Shuffle gives a new palette and the same seed gives the same one back. */
function random(seed: number): () => number {
  let a = seed >>> 0;

  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * `count` colors from one base color. Every scheme keeps lightness in a band
 * where either black or white text reads well, and alternates it a little so
 * neighbours stay apart.
 */
export function palette(base: string, scheme: Scheme, count: number, seed = 0): string[] {
  const [, baseC, H] = toOklch(base);
  const rand = random(seed + 1);
  const shift = seed * 23;
  const chroma = Math.max(0.1, Math.min(0.16, baseC || 0.14));
  const out: string[] = [];

  for (let i = 0; i < count; i++) {
    let hue: number;
    let L = i % 2 ? 0.64 : 0.56;
    let C = chroma;

    switch (scheme) {
      case 'spread':
        // The golden angle: however many tags, each new hue lands in the widest gap left.
        hue = H + i * 137.508 + shift;
        break;
      case 'analogous':
        hue = H + (i - (count - 1) / 2) * Math.min(18, 120 / Math.max(1, count)) + shift / 4;
        break;
      case 'complementary':
        hue = H + (i % 2) * 180 + Math.floor(i / 2) * 16 + shift / 2;
        break;
      case 'triadic':
        hue = H + (i % 3) * 120 + Math.floor(i / 3) * 14 + shift / 2;
        break;
      case 'tonal':
        hue = H;
        L = 0.42 + ((i * 0.37 + seed * 0.11) % 1) * 0.38;
        C = chroma * (0.7 + (i % 3) * 0.15);
        break;
      default:
        hue = rand() * 360;
        L = 0.5 + rand() * 0.2;
        C = 0.08 + rand() * 0.09;
    }

    out.push(fromOklch(L, C, ((hue % 360) + 360) % 360));
  }

  return out;
}

/** A child tag's color: its parent's hue, lighter and softer, a step further for each sibling. */
export function childShade(parent: string, index: number): string {
  const [L, C, H] = toOklch(parent);

  return fromOklch(Math.min(0.88, L + 0.1 + index * 0.05), C * 0.75, H);
}

/** One color for a single tag, like the original generator: any hue, at a chosen brightness. */
export function randomColor(brightness: 'any' | 'light' | 'dark' = 'any'): string {
  const rand = random(Date.now());
  const L = brightness === 'light' ? 0.72 + rand() * 0.12 : brightness === 'dark' ? 0.38 + rand() * 0.12 : 0.5 + rand() * 0.2;

  return fromOklch(L, 0.09 + rand() * 0.08, rand() * 360);
}
