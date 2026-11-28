/**
 * Livery's color maths, shared by the forum and the admin pages: hex parsing,
 * OKLCH (a perceptual color space, so a palette's steps look even), WCAG 2
 * contrast, and the readable text color for a background. No dependency.
 */

export type Oklch = [l: number, c: number, h: number];

/** '#rrggbb' in lower case, from '#rgb' or '#rrggbb'; null for anything else. */
export function parseHex(value: unknown): string | null {
  if (typeof value !== 'string') return null;

  const v = value.trim().toLowerCase();

  if (/^#[0-9a-f]{6}$/.test(v)) return v;
  if (/^#[0-9a-f]{3}$/.test(v)) return '#' + [...v.slice(1)].map((c) => c + c).join('');

  return null;
}

const channels = (hex: string): number[] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toGamma = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
const toHex = (rgb: number[]) =>
  '#' +
  rgb
    .map((v) =>
      Math.round(Math.min(1, Math.max(0, v)) * 255)
        .toString(16)
        .padStart(2, '0')
    )
    .join('');

export function toOklch(hex: string): Oklch {
  const [r, g, b] = channels(hex).map(toLinear);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;

  return [L, Math.hypot(A, B), ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360];
}

/** Back to hex. A color outside what a screen can show keeps its lightness and hue and loses chroma until it fits. */
export function fromOklch(L: number, C: number, H: number): string {
  const rad = (H * Math.PI) / 180;
  const l0 = Math.min(1, Math.max(0, L));

  for (let c = Math.max(0, C); c >= 0; c -= 0.004) {
    const a = c * Math.cos(rad);
    const b = c * Math.sin(rad);
    const l = (l0 + 0.3963377774 * a + 0.2158037573 * b) ** 3;
    const m = (l0 - 0.1055613458 * a - 0.0638541728 * b) ** 3;
    const s = (l0 - 0.0894841775 * a - 1.291485548 * b) ** 3;
    const rgb = [
      4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
      -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
      -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
    ];

    if (rgb.every((v) => v >= -0.0005 && v <= 1.0005)) return toHex(rgb.map(toGamma));
  }

  return toHex([l0, l0, l0].map(toGamma));
}

export function luminance(hex: string): number {
  const [r, g, b] = channels(hex).map(toLinear);

  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG 2 contrast ratio, 1 to 21. Body text needs 4.5. */
export function contrast(a: string, b: string): number {
  const x = luminance(a);
  const y = luminance(b);

  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** Of the candidates, the one that reads best on the background. */
export function bestText(bg: string, candidates: string[]): string {
  return candidates.reduce((best, c) => (contrast(bg, c) > contrast(bg, best) ? c : best));
}

/** Flarum core's own choice (common/utils/isDark): YIQ under the threshold means light text. */
export function coreIsDark(hex: string, threshold = 128): boolean {
  const [r, g, b] = channels(hex).map((v) => v * 255);

  return (r * 299 + g * 587 + b * 114) / 1000 < threshold;
}

/**
 * The automatic dark-mode color: the same hue, lifted into a lightness band
 * that sits on a dark page, with its chroma capped so a saturated tag does not
 * glare.
 */
export function darkVariant(hex: string): string {
  const [L, C, H] = toOklch(hex);

  return fromOklch(Math.min(0.78, Math.max(0.62, L + 0.08)), Math.min(C, 0.14), H);
}

/**
 * The nearest background, same hue, that reaches `target` contrast with the
 * text: lightness moves away from the text one step at a time.
 */
export function fixContrast(bg: string, text: string, target = 4.5): string {
  const [L, C, H] = toOklch(bg);
  const step = luminance(text) > 0.5 ? -0.01 : 0.01;

  for (let l = L; l >= 0 && l <= 1; l += step) {
    const candidate = fromOklch(l, C, H);
    if (contrast(candidate, text) >= target) return candidate;
  }

  return bg;
}
