export type Tokens = { onLight: string; onDark: string; threshold: number };

/**
 * The theme's two text colors (core's --text-on-light / --text-on-dark) and
 * core's YIQ threshold, resolved to hex: a theme may give them as names,
 * rgb() or other variables, so the browser does the resolving.
 */
export function readTokens(): Tokens {
  const root = getComputedStyle(document.documentElement);
  const probe = document.createElement('span');
  document.body.appendChild(probe);

  const resolve = (name: string, fallback: string): string => {
    probe.style.color = '';
    probe.style.color = root.getPropertyValue(name).trim() || fallback;
    const rgb = (getComputedStyle(probe).color.match(/\d+(\.\d+)?/g) || []).slice(0, 3).map(Number);

    return rgb.length === 3 ? '#' + rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('') : fallback;
  };

  const tokens = {
    onLight: resolve('--text-on-light', '#111111'),
    onDark: resolve('--text-on-dark', '#ffffff'),
    threshold: parseInt(getComputedStyle(document.body).getPropertyValue('--yiq-threshold').trim(), 10) || 128,
  };

  probe.remove();

  return tokens;
}
