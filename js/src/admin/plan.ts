import type Tag from 'ext:flarum/tags/common/models/Tag';
import { contrast, fixContrast, parseHex } from '../common/colors';
import { shownText } from '../common/look';
import { childShade, palette, type Scheme } from '../common/palette';
import type { Tokens } from '../common/tokens';

export type PlanOptions = {
  base: string | null;
  scheme: Scheme;
  seed: number;
  shadeChildren: boolean;
  onlyUncolored: boolean;
  autoText: boolean;
  tokens: Tokens;
};

export type Row = { tag: Tag; child: boolean; now: string | null; next: string | null; locked: boolean };

type Slot = { tag: Tag; parent: Tag | null; sibling: number };

const locked = (tag: Tag) => !!tag.attribute<boolean>('liveryLocked');

const byPosition = (a: Tag, b: Tag) => (a.position() ?? 1e9) - (b.position() ?? 1e9) || a.name().localeCompare(b.name());

/** Every tag in the order the Tags page shows them, each parent followed by its children. */
function ordered(tags: Tag[]): Slot[] {
  const slots: Slot[] = [];

  tags
    .filter((tag) => !tag.parent())
    .sort(byPosition)
    .forEach((parent) => {
      slots.push({ tag: parent, parent: null, sibling: 0 });
      tags
        .filter((tag) => tag.parent() === parent)
        .sort(byPosition)
        .forEach((child, i) => slots.push({ tag: child, parent, sibling: i }));
    });

  return slots;
}

/**
 * Every tag with the color a palette would give it. A locked tag, and a
 * colored one when only uncolored tags are being colored, keeps its color.
 * A generated color whose text would stay under 4.5:1 is nudged lighter or
 * darker until it reads.
 */
export function plan(tags: Tag[], o: PlanOptions): Row[] {
  const slots = ordered(tags);
  const keeps = (tag: Tag) => locked(tag) || (o.onlyUncolored && !!parseHex(tag.color()));
  const readable = (hex: string) => {
    const text = shownText(hex, null, o.autoText, o.tokens);
    return contrast(hex, text) < 4.5 ? fixContrast(hex, text) : hex;
  };

  const own = slots.filter((s) => !(o.shadeChildren && s.parent));
  const colors = o.base ? palette(o.base, o.scheme, own.length, o.seed).map(readable) : [];
  const next = new Map<Tag, string | null>();

  own.forEach((s, i) => next.set(s.tag, keeps(s.tag) ? parseHex(s.tag.color()) : colors[i] || null));

  slots.forEach((s) => {
    if (next.has(s.tag) || !s.parent) return;
    const parentColor = next.get(s.parent) || parseHex(s.parent.color());
    next.set(s.tag, keeps(s.tag) || !parentColor ? parseHex(s.tag.color()) : readable(childShade(parentColor, s.sibling)));
  });

  return slots.map(({ tag, parent }) => ({
    tag,
    child: !!parent,
    now: parseHex(tag.color()),
    next: next.get(tag) ?? null,
    locked: locked(tag),
  }));
}

/** A tag's own dark choice survives a recolor when it is 'auto' or 'same'; a fixed dark color would no longer match. */
export function keptDarkChoice(tag: Tag): string | null {
  const own = tag.attribute<string | null>('liveryColorDark');
  return own === 'auto' || own === 'same' ? own : null;
}

/** A recolored tag's own text colors are cleared (they were chosen for the old color); a kept tag keeps them. */
export function keptText(row: Row, dark = false): string | null {
  return row.next === row.now ? row.tag.attribute<string | null>(dark ? 'liveryTextColorDark' : 'liveryTextColor') : null;
}
