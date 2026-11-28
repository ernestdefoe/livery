import Component from 'flarum/common/Component';
import Button from 'flarum/common/components/Button';
import ColorPreviewInput from 'flarum/common/components/ColorPreviewInput';
import Select from 'flarum/common/components/Select';
import Switch from 'flarum/common/components/Switch';
import type Stream from 'flarum/common/utils/Stream';
import type Mithril from 'mithril';
import { contrast, fixContrast, parseHex } from '../../common/colors';
import { darkColorFor, shownText } from '../../common/look';
import { randomColor } from '../../common/palette';
import { adminTokens, forumAutoText, forumDarkMode, t } from '../util';
import Swatch from './Swatch';

export type LiveryStreams = {
  colorDark: Stream<string>;
  textColor: Stream<string>;
  textColorDark: Stream<string>;
  locked: Stream<boolean>;
};

type Attrs = { color: Stream<string>; livery: LiveryStreams };

/** A hex a member is still typing is not a color yet: only a whole one counts. */
const hex = (s: Stream<string>) => parseHex(s());

/**
 * Generate, text color, dark-mode color, lock, and a live preview on a light
 * and a dark page with the contrast the text gets.
 */
export default class TagColorFields extends Component<Attrs> {
  private textMode: 'auto' | 'custom' = 'auto';
  private darkMode: '' | 'same' | 'auto' | 'custom' = '';

  oninit(vnode: Mithril.Vnode<Attrs, this>) {
    super.oninit(vnode);

    const l = this.attrs.livery;
    this.textMode = l.textColor() || l.textColorDark() ? 'custom' : 'auto';

    const dark = l.colorDark();
    this.darkMode = dark === 'same' || dark === 'auto' ? dark : dark ? 'custom' : '';
  }

  view() {
    const light = hex(this.attrs.color);

    return (
      <div className="Form-group LiveryFields">
        {this.generateView()}
        {this.textView()}
        {this.darkView()}
        {this.lockView()}
        {light ? this.preview(light) : <div className="helpText">{t('edit_tag.preview_needs_color')}</div>}
      </div>
    );
  }

  /** Random colors, like the original generator: any brightness, light or dark. */
  private generateView() {
    const { color } = this.attrs;

    return (
      <div className="LiveryFields-generate">
        <Button className="Button" icon="fas fa-dice" onclick={() => color(randomColor())}>
          {t('edit_tag.random')}
        </Button>
        <Button className="Button" icon="fas fa-sun" onclick={() => color(randomColor('light'))}>
          {t('edit_tag.random_light')}
        </Button>
        <Button className="Button" icon="fas fa-moon" onclick={() => color(randomColor('dark'))}>
          {t('edit_tag.random_dark')}
        </Button>
      </div>
    );
  }

  private textView() {
    const { livery } = this.attrs;

    return [
      <label>{t('edit_tag.text_label')}</label>,
      <Select
        value={this.textMode}
        options={{ auto: t('edit_tag.text_auto'), custom: t('edit_tag.text_custom') }}
        onchange={(v: 'auto' | 'custom') => {
          this.textMode = v;
          if (v === 'auto') {
            livery.textColor('');
            livery.textColorDark('');
          }
        }}
      />,
      this.textMode === 'custom' && (
        <div className="LiveryFields-pair">
          <ColorPreviewInput className="FormControl" placeholder={t('edit_tag.light_placeholder')} bidi={livery.textColor} />
          <ColorPreviewInput className="FormControl" placeholder={t('edit_tag.dark_placeholder')} bidi={livery.textColorDark} />
        </div>
      ),
    ];
  }

  private darkView() {
    const { livery } = this.attrs;
    const forumChoice = t(`settings.dark_${forumDarkMode() === 'auto' ? 'auto' : 'same'}`);

    return [
      <label>{t('edit_tag.dark_label')}</label>,
      <Select
        value={this.darkMode}
        options={{
          '': t('edit_tag.dark_default', { choice: forumChoice }),
          same: t('settings.dark_same'),
          auto: t('settings.dark_auto'),
          custom: t('edit_tag.dark_custom'),
        }}
        onchange={(v: '' | 'same' | 'auto' | 'custom') => {
          this.darkMode = v;
          livery.colorDark(v === 'custom' ? '' : v);
        }}
      />,
      this.darkMode === 'custom' && <ColorPreviewInput className="FormControl" placeholder="#3b4b66" bidi={livery.colorDark} />,
    ];
  }

  private lockView() {
    const { livery } = this.attrs;

    return [
      <Switch state={livery.locked()} onchange={livery.locked}>
        {t('edit_tag.lock_label')}
      </Switch>,
      <div className="helpText">{t('edit_tag.lock_help')}</div>,
    ];
  }

  private preview(light: string) {
    const { color, livery } = this.attrs;
    const tokens = adminTokens();
    const auto = forumAutoText();
    const dark = darkColorFor(light, livery.colorDark(), forumDarkMode());
    const lightText = shownText(light, hex(livery.textColor), auto, tokens);
    const darkText = shownText(dark, hex(livery.textColorDark), auto, tokens);
    const ratio = contrast(light, lightText);

    return (
      <div className="LiveryFields-preview">
        <div className="LiveryFields-surfaces">
          <Swatch bg={light} text={lightText} label={t('edit_tag.on_light')} surface="light" />
          <Swatch bg={dark} text={darkText} label={t('edit_tag.on_dark')} surface="dark" />
        </div>
        {ratio < 4.5 && (
          <div className="LiveryFields-fix">
            <span className="helpText">{t('edit_tag.low_contrast', { ratio: ratio.toFixed(1) })}</span>
            <Button className="Button Button--link" onclick={() => color(fixContrast(light, lightText))}>
              {t('edit_tag.fix_contrast')}
            </Button>
          </div>
        )}
      </div>
    );
  }
}
