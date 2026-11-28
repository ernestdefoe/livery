import app from 'flarum/admin/app';
import isExtensionEnabled from 'flarum/admin/utils/isExtensionEnabled';
import { parseHex } from '../common/colors';
import { readTokens, type Tokens } from '../common/tokens';

export const EXT = 'ernestdefoe-livery';

export const t = (key: string, params: Record<string, unknown> = {}) => app.translator.trans(`${EXT}.admin.${key}`, params);

/** A switch setting as Flarum hands it over: true, '1' or 1 when on. */
export const isOn = (value: unknown): boolean => value === true || value === '1' || value === 1;

/** A setting as the admin payload has it: Flarum sends registered defaults too. */
const setting = (key: string): unknown => (app.data.settings as Record<string, unknown>)[`${EXT}.${key}`];

export const forumDarkMode = (): string => String(setting('dark_mode'));

export const forumAutoText = (): boolean => isOn(setting('auto_text'));

type BespokeTheme = { tokens?: { color?: { brand?: { light?: string } } } };

/**
 * The colors a palette can start from: the forum's two theme colors, and
 * Bespoke's brand color when Bespoke is enabled. Bespoke publishes its theme
 * tokens as the `bespoke.published` forum attribute (its widgets read the
 * same document), so nothing private is read here.
 */
export function baseColors(): Record<string, string> {
  const settings = app.data.settings as Record<string, string | undefined>;
  const bases: Record<string, string> = {};

  const primary = parseHex(settings.theme_primary_color);
  const secondary = parseHex(settings.theme_secondary_color);
  if (primary) bases.primary = primary;
  if (secondary) bases.secondary = secondary;

  if (isExtensionEnabled('ernestdefoe-bespoke')) {
    const brand = parseHex(app.forum.attribute<BespokeTheme | null>('bespoke.published')?.tokens?.color?.brand?.light);
    if (brand) bases.bespoke = brand;
  }

  return bases;
}

let tokens: Tokens | null = null;

/** The admin's text colors, read once: they only change with the color scheme. */
export const adminTokens = (): Tokens => (tokens ??= readTokens());
