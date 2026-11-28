import Component from 'flarum/common/Component';
import classList from 'flarum/common/utils/classList';
import { contrast } from '../../common/colors';
import { t } from '../util';

type Attrs = { bg: string; text: string; label: string; surface?: 'light' | 'dark' };

/** One tag pill as the forum draws it, with the contrast its text gets. */
export default class Swatch extends Component<Attrs> {
  view() {
    const { bg, text, label, surface } = this.attrs;
    const ratio = contrast(bg, text);
    const ok = ratio >= 4.5;

    return (
      <div className={classList('LiverySwatch', surface && `LiverySwatch--${surface}`)}>
        <span className="LiverySwatch-pill" style={{ background: bg, color: text }}>
          {label}
        </span>
        <span className={classList('LiverySwatch-ratio', ok ? 'is-ok' : 'is-low')} title={t(ok ? 'preview.readable' : 'preview.hard_to_read')}>
          {ratio.toFixed(1)}:1
        </span>
      </div>
    );
  }
}
