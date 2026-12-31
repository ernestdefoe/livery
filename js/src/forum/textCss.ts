/**
 * The stylesheet rule for one tag's text, as Painter writes it. No imports, so
 * the unit tests run it as it is.
 *
 * `text` is Livery's readable text on `bg`, `core` the text core would pick.
 * Only where they differ does the rule touch the label itself, so a theme's own
 * tag styling is left alone otherwise.
 */
export function tagTextCss(slug: string, bg: string, text: string, core: string): string {
  const s = cssString(slug);

  // Always: --tag-text for anything that paints a tag's color itself (Postcards' panel).
  let css = `[data-tag-vars="${s}"]{--tag-text:${text}}`;

  if (text === core) return css;

  // A link to a tag with a non-Latin slug may carry it percent-encoded.
  const hrefs = [...new Set([slug, encodeURIComponent(slug)])].map(cssString);
  const links = hrefs.map((h) => `a.TagLabel[href$="/t/${h}"]`);
  const selectors = [
    ...links,
    ...hrefs.map((h) => `.TagTile:has(>a.TagTile-info[href$="/t/${h}"])`),
    // A label that is not a link (a discussion list, search results, the tag
    // picker) only carries its color: Tag#color() hands every renderer `bg`.
    `span.TagLabel.colored[style*="${bg}" i]`,
  ];

  css += `${selectors.join(',')},[data-livery="${s}"]{--contrast-color:${text}!important;--tag-color:${text}!important;color:${text}!important}`;

  // A discussion's hero turns its labels inside out: the background is
  // --contrast-color and the text the tag's own color. Set both from the rule
  // above and the label is one color on itself, so give the text back its tag color.
  css += `${links.map((l) => `.DiscussionHero .TagsLabel ${l}`).join(',')}{--tag-color:var(--tag-bg)!important;color:var(--tag-bg)!important}`;

  return css;
}

/** A value safe inside a double-quoted CSS string: quotes, backslashes and line breaks escaped as code points. */
export function cssString(value: string): string {
  return value.replace(/["\\\n\r\f]/g, (c) => `\\${c.charCodeAt(0).toString(16)} `);
}
