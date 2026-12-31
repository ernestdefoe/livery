import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tagTextCss } from '../src/forum/textCss.ts';

type Rule = { selectors: string[]; body: string };

/** The sheet's rules, split on braces (no nesting in what Painter writes). */
function rules(css: string): Rule[] {
  return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, sel, body]) => ({ selectors: splitSelectors(sel), body }));
}

/** Selectors split on top-level commas (not the ones inside :has(...) or [..."..."]). */
function splitSelectors(list: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let quoted = false;
  let cur = '';
  for (const c of list) {
    if (c === '"') quoted = !quoted;
    if (!quoted && (c === '(' || c === '[')) depth++;
    if (!quoted && (c === ')' || c === ']')) depth--;
    if (c === ',' && !depth && !quoted) {
      out.push(cur.trim());
      cur = '';
    } else cur += c;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

/** CSS specificity [ids, classes + attributes + pseudo-classes, elements] of a simple selector chain. */
function specificity(selector: string): [number, number, number] {
  const s = selector.replace(/"[^"]*"/g, '""');
  const ids = (s.match(/#[\w-]+/g) || []).length;
  const classes = (s.match(/\.[\w-]+/g) || []).length + (s.match(/\[[^\]]*\]/g) || []).length + (s.match(/:(?!:)[\w-]+/g) || []).length;
  const elements = (s.replace(/\[[^\]]*\]|\.[\w-]+|#[\w-]+|:[\w-]+(\([^)]*\))?/g, ' ').match(/[a-z][\w-]*/gi) || []).length;
  return [ids, classes, elements];
}

const beats = (a: [number, number, number], b: [number, number, number]) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

/** The value an !important custom property gets on an element matched by `target`, from the rules that match it. */
function winning(css: string, prop: string, matches: (selector: string) => boolean): string | null {
  let best: { spec: [number, number, number]; value: string } | null = null;
  for (const rule of rules(css)) {
    const m = rule.body.match(new RegExp(`(?:^|;)${prop.replace(/-/g, '\\-')}:([^;!]+)!important`));
    if (!m) continue;
    for (const sel of rule.selectors.filter(matches)) {
      const spec = specificity(sel);
      if (!best || beats(spec, best.spec) >= 0) best = { spec, value: m[1] };
    }
  }
  return best?.value ?? null;
}

// Food & Recipes on the showcase: core picks white, Livery black.
const FOOD = tagTextCss('food', '#ea580c', '#1f1c14', '#ffffff');

test('a label in a discussion hero gets its tag color as text, not the text color on itself', () => {
  // The hero label is <a class="TagLabel colored" href="/t/food"> inside .DiscussionHero .TagsLabel.
  const inHero = (sel: string) => sel === 'a.TagLabel[href$="/t/food"]' || sel === '.DiscussionHero .TagsLabel a.TagLabel[href$="/t/food"]';

  // Its background is --contrast-color: Livery's readable text color.
  assert.equal(winning(FOOD, '--contrast-color', inHero), '#1f1c14');
  // Its text is --tag-color: the tag's own color, so the two differ.
  assert.equal(winning(FOOD, '--tag-color', inHero), 'var(--tag-bg)');
  assert.equal(winning(FOOD, 'color', inHero), 'var(--tag-bg)');
});

test('outside a hero a linked label keeps the readable text', () => {
  const link = (sel: string) => sel === 'a.TagLabel[href$="/t/food"]';
  assert.equal(winning(FOOD, '--tag-color', link), '#1f1c14');
});

test('a label that is not a link (discussion list, search, tag picker) gets the readable text too', () => {
  // <span class="TagLabel colored" style="--tag-bg: #ea580c;">: matched by its color.
  const span = (sel: string) => /^span\.TagLabel\.colored\[style\*="#ea580c" i\]$/.test(sel);
  assert.equal(winning(FOOD, '--tag-color', span), '#1f1c14');
});

test('a percent-encoded link to a non-Latin slug is matched, in the hero too', () => {
  const css = tagTextCss('кухня', '#e11d48', '#14191f', '#ffffff');
  const enc = encodeURIComponent('кухня');
  assert.ok(css.includes(`a.TagLabel[href$="/t/${enc}"]`));
  assert.ok(css.includes(`.DiscussionHero .TagsLabel a.TagLabel[href$="/t/${enc}"]`));
});

test('where core already picks the same text, only --tag-text is written', () => {
  assert.equal(tagTextCss('general', '#2563eb', '#ffffff', '#ffffff'), '[data-tag-vars="general"]{--tag-text:#ffffff}');
});

test('a slug cannot break out of its selector', () => {
  const css = tagTextCss('a"]{x}', '#ea580c', '#1f1c14', '#ffffff');
  assert.ok(!css.includes('a"]{x}'));
});
