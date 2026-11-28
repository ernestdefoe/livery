import m from 'mithril';
import app from 'flarum/admin/app';
import ExtensionPage from 'flarum/admin/components/ExtensionPage';
import Button from 'flarum/common/components/Button';
import ColorPreviewInput from 'flarum/common/components/ColorPreviewInput';
import LoadingIndicator from 'flarum/common/components/LoadingIndicator';
import Select from 'flarum/common/components/Select';
import Switch from 'flarum/common/components/Switch';
import humanTime from 'flarum/common/helpers/humanTime';
import classList from 'flarum/common/utils/classList';
import Stream from 'flarum/common/utils/Stream';
import type Tag from 'ext:flarum/tags/common/models/Tag';
import { contrast, fixContrast, parseHex } from '../../common/colors';
import { darkColorFor, shownText } from '../../common/look';
import { childShade, palette, SCHEMES, type Scheme } from '../../common/palette';
import { adminTokens, baseColors, t } from '../util';
import Swatch from './Swatch';

type Batch = { id: string; createdAt: string; tagCount: number };
type Row = { tag: Tag; child: boolean; now: string | null; next: string | null; locked: boolean };

/**
 * Administration → Livery: the two forum-wide settings, then "color every
 * tag": pick a starting color and a scheme, see every tag before and after in
 * light and dark, apply it as one change, undo the newest change.
 */
export default class LiveryPage extends ExtensionPage {
  private tags: Tag[] | null = null;
  private batches: Batch[] = [];
  private base = Stream('primary');
  private customBase = Stream('#4d698e');
  private scheme: Scheme = 'spread';
  private seed = 0;
  private shadeChildren = true;
  private onlyUncolored = false;
  private busy = false;

  oninit(vnode: any) {
    super.oninit(vnode);

    if (!baseColors()[this.base()]) this.base('custom');

    this.loadTags();
    this.loadBatches();
  }

  content() {
    return (
      <div className="ExtensionPage-settings LiveryPage">
        <div className="container">
          <section className="LiveryPage-section">
            <h3>{t('settings.heading')}</h3>
            <div className="Form">
              {this.buildSettingComponent({
                type: 'select',
                setting: 'ernestdefoe-livery.dark_mode',
                label: t('settings.dark_label'),
                help: t('settings.dark_help'),
                options: { same: t('settings.dark_same'), auto: t('settings.dark_auto') },
              })}
              {this.buildSettingComponent({
                type: 'switch',
                setting: 'ernestdefoe-livery.auto_text',
                label: t('settings.auto_text_label'),
                help: t('settings.auto_text_help'),
              })}
              <div className="Form-group">{this.submitButton()}</div>
            </div>
          </section>

          <section className="LiveryPage-section">
            <h3>{t('palette.heading')}</h3>
            <p className="helpText">{t('palette.intro')}</p>
            {this.tags ? this.paletteView() : <LoadingIndicator />}
          </section>
        </div>
      </div>
    );
  }

  private paletteView() {
    const bases = baseColors();
    const rows = this.rows();
    const changed = rows.filter((r) => r.next !== r.now);
    const locked = rows.filter((r) => r.locked).length;
    const newest = this.batches[0];

    return (
      <div className="LiveryPalette">
        <div className="LiveryPalette-controls">
          <div className="Form-group">
            <label>{t('palette.base_label')}</label>
            <Select
              value={this.base()}
              onchange={this.base}
              options={{
                ...Object.fromEntries(Object.entries(bases).map(([key, hex]) => [key, t(`palette.base_${key}`, { hex })])),
                custom: t('palette.base_custom'),
              }}
            />
            {this.base() === 'custom' && <ColorPreviewInput className="FormControl" bidi={this.customBase} />}
          </div>

          <div className="Form-group">
            <label>{t('palette.scheme_label')}</label>
            <div className="LiveryPalette-schemes" role="radiogroup">
              {SCHEMES.map((scheme) => (
                <button
                  type="button"
                  role="radio"
                  aria-checked={this.scheme === scheme ? 'true' : 'false'}
                  className={classList('LiveryChip', this.scheme === scheme && 'is-active')}
                  onclick={() => (this.scheme = scheme)}
                >
                  {t(`palette.scheme_${scheme}`)}
                </button>
              ))}
            </div>
          </div>

          <Switch state={this.shadeChildren} onchange={(v: boolean) => (this.shadeChildren = v)}>
            {t('palette.shade_children')}
          </Switch>
          <Switch state={this.onlyUncolored} onchange={(v: boolean) => (this.onlyUncolored = v)}>
            {t('palette.only_uncolored')}
          </Switch>

          <div className="LiveryPalette-buttons">
            <Button className="Button" icon="fas fa-shuffle" onclick={() => this.seed++}>
              {t('palette.shuffle')}
            </Button>
            <Button
              className="Button Button--primary"
              icon="fas fa-check"
              loading={this.busy}
              disabled={!changed.length}
              onclick={() => this.apply(changed)}
            >
              {t('palette.apply', { count: changed.length })}
            </Button>
            {newest && (
              <Button className="Button" icon="fas fa-rotate-left" disabled={this.busy} onclick={() => this.undo(newest)}>
                {t('palette.undo', { count: newest.tagCount, time: humanTime(new Date(newest.createdAt)) })}
              </Button>
            )}
          </div>
          <p className="helpText">{t('palette.apply_help', { keep: 5 })}</p>
        </div>

        <div className="LiveryPalette-preview">
          <p className="LiveryPalette-summary">{this.summary(rows, changed.length, locked)}</p>
          <div className="LiveryPalette-head" aria-hidden="true">
            <span>{t('preview.tag')}</span>
            <span>{t('preview.now')}</span>
            <span>{t('preview.light')}</span>
            <span>{t('preview.dark')}</span>
          </div>
          {rows.map((row) => this.rowView(row))}
        </div>
      </div>
    );
  }

  private rowView(row: Row) {
    const tokens = adminTokens();
    const auto = this.autoText();
    const name = row.tag.name();
    const next = row.next;
    const dark = next ? darkColorFor(next, this.darkChoice(row.tag), this.setting('ernestdefoe-livery.dark_mode')()) : null;

    return (
      <div className={classList('LiveryRow', row.child && 'LiveryRow--child', row.locked && 'LiveryRow--locked')}>
        <span className="LiveryRow-name">
          {row.locked && <i className="fas fa-lock" aria-label={t('preview.locked')} />} {name}
        </span>
        <span className="LiveryRow-now">
          {row.now ? (
            <Swatch bg={row.now} text={shownText(row.now, row.tag.attribute('liveryTextColor'), auto, tokens)} label={name} />
          ) : (
            <em>{t('preview.none')}</em>
          )}
        </span>
        <span className="LiveryRow-light">
          {next ? <Swatch bg={next} text={shownText(next, this.keptText(row), auto, tokens)} label={name} /> : <em>{t('preview.none')}</em>}
        </span>
        <span className="LiveryRow-dark">
          {dark ? (
            <Swatch bg={dark} text={shownText(dark, this.keptText(row, true), auto, tokens)} label={name} surface="dark" />
          ) : (
            <em>{t('preview.none')}</em>
          )}
        </span>
      </div>
    );
  }

  private summary(rows: Row[], changed: number, locked: number) {
    const low = rows.filter((r) => r.next && this.lowContrast(r.next, this.keptText(r))).length;

    return [t('preview.summary', { changed, locked }), ' ', low ? t('preview.summary_low', { count: low }) : t('preview.summary_ok')];
  }

  private lowContrast(bg: string, own: string | null): boolean {
    const text = shownText(bg, own, this.autoText(), adminTokens());
    return contrast(bg, text) < 4.5;
  }

  /** Every tag in the order the Tags page shows them, each parent followed by its children, with its new color. */
  private rows(): Row[] {
    const all = this.tags || [];
    const byPosition = (a: Tag, b: Tag) => (a.position() ?? 1e9) - (b.position() ?? 1e9) || a.name().localeCompare(b.name());
    const parents = all.filter((tag) => !tag.parent()).sort(byPosition);
    const childrenOf = (parent: Tag) => all.filter((tag) => tag.parent() === parent).sort(byPosition);

    const base = this.base() === 'custom' ? parseHex(this.customBase()) : baseColors()[this.base()];
    const ordered: { tag: Tag; parent: Tag | null; sibling: number }[] = [];
    parents.forEach((parent) => {
      ordered.push({ tag: parent, parent: null, sibling: 0 });
      childrenOf(parent).forEach((child, i) => ordered.push({ tag: child, parent, sibling: i }));
    });

    const own = ordered.filter((o) => !(this.shadeChildren && o.parent));
    // A generated color whose text would stay under 4.5:1 is nudged lighter or darker until it reads.
    const readable = (hex: string) => {
      const text = shownText(hex, null, this.autoText(), adminTokens());
      return contrast(hex, text) < 4.5 ? fixContrast(hex, text) : hex;
    };
    const colors = base ? palette(base, this.scheme, own.length, this.seed).map(readable) : [];
    const result = new Map<Tag, string | null>();

    own.forEach((o, i) => result.set(o.tag, this.keeps(o.tag) ? parseHex(o.tag.color()) : colors[i] || null));
    ordered.forEach((o) => {
      if (!result.has(o.tag)) {
        const parentColor = result.get(o.parent!) || parseHex(o.parent!.color());
        result.set(o.tag, this.keeps(o.tag) || !parentColor ? parseHex(o.tag.color()) : readable(childShade(parentColor, o.sibling)));
      }
    });

    return ordered.map(({ tag, parent }) => ({
      tag,
      child: !!parent,
      now: parseHex(tag.color()),
      next: result.get(tag) ?? null,
      locked: !!tag.attribute('liveryLocked'),
    }));
  }

  /** The switch as it stands on this page, saved or not, so the preview follows it. */
  private autoText(): boolean {
    const v = this.setting('ernestdefoe-livery.auto_text')() as unknown;
    return v === true || v === '1' || v === 1;
  }

  /** A locked tag, and a colored one when only uncolored tags are being colored, keeps its color. */
  private keeps(tag: Tag): boolean {
    return !!tag.attribute('liveryLocked') || (this.onlyUncolored && !!parseHex(tag.color()));
  }

  /** A tag's own dark choice survives a recolor when it is 'auto' or 'same'; a fixed dark color would no longer match. */
  private darkChoice(tag: Tag): string | null {
    const own = tag.attribute<string | null>('liveryColorDark');
    return own === 'auto' || own === 'same' ? own : null;
  }

  /** A recolored tag's own text colors are cleared (they were chosen for the old color); a kept tag keeps them. */
  private keptText(row: Row, dark = false): string | null {
    return row.next === row.now ? row.tag.attribute(dark ? 'liveryTextColorDark' : 'liveryTextColor') : null;
  }

  private apply(changed: Row[]) {
    this.busy = true;

    const changes = changed.map((row) => ({
      id: Number(row.tag.id()),
      color: row.next,
      colorDark: this.darkChoice(row.tag),
      textColor: null,
      textColorDark: null,
    }));

    app
      .request({
        method: 'POST',
        url: `${app.forum.attribute('apiUrl')}/livery-batches`,
        body: { data: { type: 'livery-batches', attributes: { changes } } },
      })
      .then(() => {
        changed.forEach((row, i) =>
          row.tag.pushAttributes({
            color: changes[i].color,
            liveryColorDark: changes[i].colorDark,
            liveryTextColor: null,
            liveryTextColorDark: null,
          })
        );
        app.alerts.show({ type: 'success' }, t('palette.applied', { count: changes.length }));
        return this.loadBatches();
      })
      .catch(() => {
        /* app.request already showed the error */
      })
      .finally(() => {
        this.busy = false;
        m.redraw();
      });
  }

  private undo(batch: Batch) {
    this.busy = true;

    app
      .request({ method: 'DELETE', url: `${app.forum.attribute('apiUrl')}/livery-batches/${batch.id}` })
      .then(() => Promise.all([this.loadTags(true), this.loadBatches()]))
      .then(() => app.alerts.show({ type: 'success' }, t('palette.undone')))
      .catch(() => {
        /* app.request already showed the error */
      })
      .finally(() => {
        this.busy = false;
        m.redraw();
      });
  }

  /** Every tag, with Livery's values. `fresh` asks the API again, after an undo changed them on the server. */
  private loadTags(fresh = false): Promise<void> {
    const load = fresh ? app.store.find<Tag[]>('tags', { include: 'parent' }) : (app as any).tagList.load(['parent']);

    return load.then(() => {
      this.tags = app.store.all<Tag>('tags');
      m.redraw();
    });
  }

  private loadBatches(): Promise<void> {
    return app.request<any>({ method: 'GET', url: `${app.forum.attribute('apiUrl')}/livery-batches` }).then((doc) => {
      this.batches = (doc.data || []).map((d: any) => ({ id: d.id, createdAt: d.attributes.createdAt, tagCount: d.attributes.tagCount }));
      m.redraw();
    });
  }
}
