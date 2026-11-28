import { extend } from 'flarum/common/extend';
import Stream from 'flarum/common/utils/Stream';
import type ItemList from 'flarum/common/utils/ItemList';
import type Mithril from 'mithril';
import TagColorFields, { type LiveryStreams } from './components/TagColorFields';

/**
 * Livery's fields in core's Edit Tag dialog, right under its Color field.
 *
 * 🚨 By module name with the `ext:` prefix: Flarum 2 modals are lazy chunks,
 * so a static import of EditTagModal is undefined, and a name without the
 * prefix points at a core module that never loads.
 */
const MODAL = 'ext:flarum/tags/admin/components/EditTagModal';

export default function addTagFields() {
  extend(MODAL, 'oninit', function (this: any) {
    const tag = this.tag;

    this.livery = {
      colorDark: Stream<string>(tag.attribute('liveryColorDark') || ''),
      textColor: Stream<string>(tag.attribute('liveryTextColor') || ''),
      textColorDark: Stream<string>(tag.attribute('liveryTextColorDark') || ''),
      locked: Stream<boolean>(!!tag.attribute('liveryLocked')),
    } satisfies LiveryStreams;
  });

  extend(MODAL, 'fields', function (this: any, items: ItemList<Mithril.Children>) {
    items.add('livery', <TagColorFields color={this.color} livery={this.livery} />, 19);
  });

  extend(MODAL, 'submitData', function (this: any, data: Record<string, unknown>) {
    const l: LiveryStreams = this.livery;

    data.liveryColorDark = l.colorDark() || null;
    data.liveryTextColor = l.textColor() || null;
    data.liveryTextColorDark = l.textColorDark() || null;
    data.liveryLocked = l.locked();
  });
}
