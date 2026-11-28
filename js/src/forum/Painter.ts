import m from 'mithril';
import app from 'flarum/forum/app';
import type Tag from 'ext:flarum/tags/common/models/Tag';
import { coreIsDark, parseHex } from '../common/colors';
import { darkColorFor, textFor } from '../common/look';
import { readTokens, type Tokens } from '../common/tokens';

/**
 * Paints every tag the page renders.
 *
 * The background: `Tag#color()` is wrapped (forum only), so in dark mode every
 * renderer, core's and other extensions' alike, gets the tag's dark color
 * without knowing Livery exists.
 *
 * The text: one stylesheet, with a rule only for a tag whose readable text
 * differs from core's pick, or that has its own text color. Rules are added
 * the first time a tag is drawn, so the sheet only ever covers tags the visitor
 * has already loaded, and a guest never sees a restricted tag's slug.
 *
 * 🚨 Custom properties, not `color`: core's `.TagLabel-text` sets
 * `color: var(--tag-color) !important`, so a plain color rule loses.
 */
export default class Painter {
  private rules = new Map<string, string>();
  private signatures = new Map<string, string>();
  private tokens: Tokens | null = null;
  private style: HTMLStyleElement | null = null;
  private queued = false;

  constructor() {
    // A color scheme change (the member's switch, the system's, a theme's
    // own toggle) changes every tag's colors: start over and redraw.
    new MutationObserver(() => {
      this.rules.clear();
      this.signatures.clear();
      this.tokens = null;
      this.flush();
      m.redraw();
    }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  }

  isDark(): boolean {
    return (document.documentElement.getAttribute('data-theme') || '').startsWith('dark');
  }

  /** The background a renderer should use now, from core's light color. */
  paint(tag: Tag, light: string | null | undefined): string | null | undefined {
    const hex = parseHex(light);
    if (!hex) return light;

    const dark = this.isDark();
    const bg = dark ? darkColorFor(hex, tag.attribute<string | null>('liveryColorDark'), app.forum.attribute<string>('liveryDarkMode')) : hex;

    this.textRule(tag, bg, dark);

    return bg;
  }

  private textRule(tag: Tag, bg: string, dark: boolean): void {
    const slug = tag.slug();
    if (!slug) return;

    const tokens = this.readTokens();
    const own = tag.attribute<string | null>(dark ? 'liveryTextColorDark' : 'liveryTextColor');
    const text = textFor(bg, own, !!app.forum.attribute('liveryAutoText'), tokens);
    const signature = `${bg}|${text}`;

    if (this.signatures.get(slug) === signature) return;
    this.signatures.set(slug, signature);

    if (!text) {
      this.rules.delete(slug);
    } else {
      const s = slug.replace(/["\\]/g, '\\$&');
      const core = coreIsDark(bg, tokens.threshold) ? tokens.onDark : tokens.onLight;

      // Always: --tag-text for anything that paints a tag's color itself (Postcards' panel).
      let css = `[data-tag-vars="${s}"]{--tag-text:${text}}`;

      // Only where core would pick differently, so a theme's own tag styling is left alone otherwise.
      if (text !== core) {
        css +=
          `a.TagLabel[href$="/t/${s}"],.TagTile:has(>a.TagTile-info[href$="/t/${s}"]),[data-livery="${s}"]` +
          `{--contrast-color:${text}!important;--tag-color:${text}!important;color:${text}!important}`;
      }

      this.rules.set(slug, css);
    }

    this.flush();
  }

  /** One write of the whole sheet per batch of changes, never one per tag. */
  private flush(): void {
    if (this.queued) return;
    this.queued = true;

    queueMicrotask(() => {
      this.queued = false;

      if (!this.style) {
        this.style = document.createElement('style');
        this.style.id = 'livery-tag-text';
        document.head.appendChild(this.style);
      }

      this.style.textContent = [...this.rules.values()].join('\n');
    });
  }

  private readTokens(): Tokens {
    return (this.tokens ??= readTokens());
  }
}
