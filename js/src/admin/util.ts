import app from 'flarum/admin/app';
import { parseHex } from '../common/colors';
import { readTokens, type Tokens } from '../common/tokens';

export const EXT = 'ernestdefoe-livery';

export const t = (key: string, params: Record<string, unknown> = {}) => app.translator.trans(`${EXT}.admin.${key}`, params);

/** A setting as the admin payload has it: Flarum sends registered defaults too. */
const setting = (key: string): unknown => (app.data.settings as Record<string, unknown>)[`${EXT}.${key}`];

export const forumDarkMode = (): string => String(setting('dark_mode'));

export const forumAutoText = (): boolean => {
  const v = setting('auto_text');
  return v === true || v === '1' || v === 1;
};

/** The colors a palette can start from: the forum's two theme colors, and Bespoke's brand color when Bespoke is on. */
export function baseColors(): Record<string, string> {
  const settings = app.data.settings as Record<string, string | undefined>;
  const bases: Record<string, string> = {};

  const primary = parseHex(settings.theme_primary_color);
  const secondary = parseHex(settings.theme_secondary_color);
  if (primary) bases.primary = primary;
  if (secondary) bases.secondary = secondary;

  if (enabled('ernestdefoe-bespoke')) {
    try {
      const doc = JSON.parse(settings['bespoke.published'] || '{}');
      const brand = parseHex(doc?.tokens?.color?.brand?.light ?? doc?.color?.brand?.light);
      if (brand) bases.bespoke = brand;
    } catch {
      // A theme that was never published has no brand color to offer; the forum's own colors remain.
    }
  }

  return bases;
}

function enabled(id: string): boolean {
  try {
    return (JSON.parse((app.data.settings as Record<string, string>).extensions_enabled || '[]') as string[]).includes(id);
  } catch {
    // An unreadable list means no optional integration is offered.
    return false;
  }
}

let tokens: Tokens | null = null;

/** The admin's text colors, read once: they only change with the color scheme. */
export const adminTokens = (): Tokens => (tokens ??= readTokens());
