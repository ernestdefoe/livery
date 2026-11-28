import { bestText, coreIsDark, darkVariant, parseHex } from './colors';
import type { Tokens } from './tokens';

/**
 * What a tag looks like: the same rules on the forum and in the admin
 * previews, so a preview never promises something the forum does not draw.
 */

/** The dark-mode background: the tag's own choice ('auto', 'same' or a hex), else the forum's default. */
export function darkColorFor(light: string, own: string | null | undefined, forumDefault: string | null | undefined): string {
  const mode = own || forumDefault;

  if (mode === 'auto') return darkVariant(light);

  return parseHex(mode) || light;
}

/** The text color Livery draws, or null to leave core's own pick. */
export function textFor(bg: string, own: string | null | undefined, autoText: boolean, tokens: Tokens): string | null {
  return parseHex(own) || (autoText ? bestText(bg, [tokens.onLight, tokens.onDark]) : null);
}

/** The text color the visitor ends up seeing: Livery's, or core's when Livery leaves it alone. */
export function shownText(bg: string, own: string | null | undefined, autoText: boolean, tokens: Tokens): string {
  return textFor(bg, own, autoText, tokens) || (coreIsDark(bg, tokens.threshold) ? tokens.onDark : tokens.onLight);
}
