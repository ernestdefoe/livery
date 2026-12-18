import m from 'mithril';
import app from 'flarum/admin/app';
import ExtensionPage, { type ExtensionPageAttrs } from 'flarum/admin/components/ExtensionPage';
import Button from 'flarum/common/components/Button';
import ColorPreviewInput from 'flarum/common/components/ColorPreviewInput';
import LoadingIndicator from 'flarum/common/components/LoadingIndicator';
import Select from 'flarum/common/components/Select';
import Switch from 'flarum/common/components/Switch';
import humanTime from 'flarum/common/helpers/humanTime';
import classList from 'flarum/common/utils/classList';
import extractText from 'flarum/common/utils/extractText';
import Stream from 'flarum/common/utils/Stream';
import type Tag from 'ext:flarum/tags/common/models/Tag';
import type LiveryBatch from '../../common/models/LiveryBatch';
import { contrast, parseHex } from '../../common/colors';
import { darkColorFor, shownText } from '../../common/look';
import { SCHEMES, type Scheme } from '../../common/palette';
import { keptDarkChoice, keptText, plan, type Row } from '../plan';
import { adminTokens, baseColors, isOn, t } from '../util';
import Swatch from './Swatch';

/**
 * Administration → Livery: the two forum-wide settings, then "color every
 * tag": pick a starting color and a scheme, see every tag before and after in
 * light and dark, apply it as one change, undo the newest change.
 */
export default class LiveryPage extends ExtensionPage {
  private tags: Tag[] | null = null;
  private batches: LiveryBatch[] = [];
  private base = Stream('primary');
  private customBase = Stream('#4d698e');
  private scheme: Scheme = 'spread';
  private seed = 0;
  private shadeChildren = true;
  private onlyUncolored = false;
  private busy = false;
  /** Tags whose lock is being saved: their button waits for the answer. */
  private locking = new Set<string>();

  oninit(vnode: m.Vnode<ExtensionPageAttrs, this>) {
    super.oninit(vnode);

    if (!baseColors()[this.base()]) this.base('custom');

    this.loadTags().catch(() => {
      // The request already showed its error; show an empty palette rather than a spinner forever.
      this.tags ??= [];
      m.redraw();
    });
    this.loadBatches().catch(() => {
      /* the request already showed its error, and there is simply nothing to undo */
    });
  }

  content() {
    return (
      <div className="ExtensionPage-settings LiveryPage">
        <div className="container">
          <section className="LiveryPage-section">
            <h3>{t('settings.heading')}</h3>
            {this.settingsView()}
          </section>

          <section className="LiveryPage-section">
            <h3>{t('palette.heading')}</h3>
            <p className="helpText">{t('palette.intro')}</p>
            {this.tags ? this.paletteView(this.rows()) : <LoadingIndicator />}
          </section>
        </div>
      </div>
    );
  }

  private settingsView() {
    return (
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
    );
  }

  private paletteView(rows: Row[]) {
    return (
      <div className="LiveryPalette">
        {this.controlsView(rows)}
        {this.previewView(rows)}
      </div>
    );
  }

  private controlsView(rows: Row[]) {
    const bases = baseColors();
    const options = Object.fromEntries(Object.entries(bases).map(([key, hex]) => [key, t(`palette.base_${key}`, { hex })]));

    return (
      <div className="LiveryPalette-controls">
        <div className="Form-group">
          <label>{t('palette.base_label')}</label>
          <Select value={this.base()} onchange={this.base} options={{ ...options, custom: t('palette.base_custom') }} />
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

        {this.buttonsView(rows.filter((r) => r.next !== r.now))}
        <p className="helpText">{t('palette.apply_help')}</p>
      </div>
    );
  }

  private buttonsView(changed: Row[]) {
    const newest = this.batches[0];

    return (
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
            {t('palette.undo', { count: newest.tagCount(), time: humanTime(newest.createdAt()!) })}
          </Button>
        )}
      </div>
    );
  }

  private previewView(rows: Row[]) {
    const changed = rows.filter((r) => r.next !== r.now).length;
    const locked = rows.filter((r) => r.locked).length;
    const low = rows.filter((r) => r.next && contrast(r.next, this.text(r.next, keptText(r))) < 4.5).length;

    return (
      <div className="LiveryPalette-preview">
        <p className="LiveryPalette-summary">
          {t('preview.summary', { changed, locked })} {low ? t('preview.summary_low', { count: low }) : t('preview.summary_ok')}
        </p>
        <div className="LiveryPalette-head" aria-hidden="true">
          <span>{t('preview.tag')}</span>
          <span>{t('preview.now')}</span>
          <span>{t('preview.light')}</span>
          <span>{t('preview.dark')}</span>
        </div>
        {rows.map((row) => this.rowView(row))}
      </div>
    );
  }

  private rowView(row: Row) {
    const name = row.tag.name();
    const dark = row.next ? darkColorFor(row.next, keptDarkChoice(row.tag), this.setting('ernestdefoe-livery.dark_mode')()) : null;
    // A fresh vnode for each cell: Mithril breaks the DOM when one vnode is drawn twice.
    const none = () => <em>{t('preview.none')}</em>;
    const lockLabel = extractText(t(row.locked ? 'preview.unlock' : 'preview.lock', { name }));

    return (
      <div className={classList('LiveryRow', row.child && 'LiveryRow--child', row.locked && 'LiveryRow--locked')}>
        <span className="LiveryRow-name">
          <button
            type="button"
            className={classList('LiveryRow-lock', row.locked && 'is-locked')}
            aria-pressed={row.locked ? 'true' : 'false'}
            aria-label={lockLabel}
            title={lockLabel}
            // Not disabled while it saves: a disabled button drops keyboard focus.
            aria-busy={this.locking.has(row.tag.id()!) ? 'true' : undefined}
            disabled={this.busy}
            onclick={() => this.toggleLock(row.tag)}
          >
            <i className={row.locked ? 'fas fa-lock' : 'fas fa-lock-open'} aria-hidden="true" />
          </button>
          <span className="LiveryRow-label">{name}</span>
        </span>
        <span className="LiveryRow-now">
          {row.now ? <Swatch bg={row.now} text={this.text(row.now, row.tag.attribute<string | null>('liveryTextColor'))} label={name} /> : none()}
        </span>
        <span className="LiveryRow-light">{row.next ? <Swatch bg={row.next} text={this.text(row.next, keptText(row))} label={name} /> : none()}</span>
        <span className="LiveryRow-dark">
          {dark ? <Swatch bg={dark} text={this.text(dark, keptText(row, true))} label={name} surface="dark" /> : none()}
        </span>
      </div>
    );
  }

  /** The text the forum would draw on a background, with the switches as they stand on this page. */
  private text(bg: string, own: string | null): string {
    return shownText(bg, own, this.autoText(), adminTokens());
  }

  /** The Readable tag text switch as it stands on this page, saved or not, so the preview follows it. */
  private autoText(): boolean {
    return isOn(this.setting('ernestdefoe-livery.auto_text')());
  }

  private rows(): Row[] {
    return plan(this.tags || [], {
      base: this.base() === 'custom' ? parseHex(this.customBase()) : baseColors()[this.base()] || null,
      scheme: this.scheme,
      seed: this.seed,
      shadeChildren: this.shadeChildren,
      onlyUncolored: this.onlyUncolored,
      autoText: this.autoText(),
      tokens: adminTokens(),
    });
  }

  /**
   * Lock or unlock one tag right here, as the Edit Tag dialog would: one
   * PATCH of the tag. The store changes at once (and back if the save fails),
   * so the preview and the summary follow without a reload, and the Edit Tag
   * dialog opens with the same lock because it reads the same model.
   */
  private toggleLock(tag: Tag) {
    const id = tag.id()!;
    if (this.locking.has(id)) return;

    this.locking.add(id);

    // Saved or not, the button is free again and shows the stored lock: on a
    // failed save the model is already back as it was, and the request showed its error.
    const settle = () => {
      this.locking.delete(id);
      m.redraw();
    };

    tag.save({ liveryLocked: !tag.attribute<boolean>('liveryLocked') }).then(settle, settle);
  }

  private apply(changed: Row[]) {
    this.busy = true;

    const changes = changed.map((row) => ({
      id: Number(row.tag.id()),
      color: row.next,
      colorDark: keptDarkChoice(row.tag),
      textColor: null,
      textColorDark: null,
    }));

    app.store
      .createRecord<LiveryBatch>('livery-batches')
      .save({ changes })
      .then(() => {
        changed.forEach((row, i) =>
          row.tag.pushAttributes({ color: changes[i].color, liveryColorDark: changes[i].colorDark, liveryTextColor: null, liveryTextColorDark: null })
        );
        app.alerts.show({ type: 'success' }, t('palette.applied', { count: changes.length }));
        return this.loadBatches();
      })
      .catch(() => {
        /* the request already showed its error */
      })
      .finally(() => this.done());
  }

  private undo(batch: LiveryBatch) {
    this.busy = true;

    batch
      .delete()
      .then(() => Promise.all([this.loadTags(true), this.loadBatches()]))
      .then(() => app.alerts.show({ type: 'success' }, t('palette.undone')))
      .catch(() => {
        /* the request already showed its error */
      })
      .finally(() => this.done());
  }

  private done() {
    this.busy = false;
    m.redraw();
  }

  /** Every tag, with Livery's values. `fresh` asks the API again, after an undo changed them on the server. */
  private loadTags(fresh = false): Promise<void> {
    const load = fresh ? app.store.find<Tag[]>('tags', { include: 'parent' }) : app.tagList.load(['parent']);

    return load.then(() => {
      this.tags = app.store.all<Tag>('tags');
      m.redraw();
    });
  }

  private loadBatches(): Promise<void> {
    return app.store.find<LiveryBatch[]>('livery-batches').then((batches) => {
      this.batches = [...batches];
      m.redraw();
    });
  }
}
