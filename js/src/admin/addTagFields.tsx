import { extend } from 'flarum/common/extend';
import Stream from 'flarum/common/utils/Stream';
import type ItemList from 'flarum/common/utils/ItemList';
import type EditTagModal from 'ext:flarum/tags/admin/components/EditTagModal';
import TagColorFields, { type LiveryStreams } from './components/TagColorFields';

/**
 * Livery's fields in core's Edit Tag dialog, right under its Color field.
 *
 * 🚨 By module name with the `ext:` prefix: Flarum 2 modals can be lazy
 * chunks, so a static import of EditTagModal may be undefined, and a name
 * without the prefix points at a core module that never loads. Only its type
 * is imported.
 */
const MODAL = 'ext:flarum/tags/admin/components/EditTagModal';

type Modal = EditTagModal & { livery: LiveryStreams };

export default function addTagFields() {
  extend(MODAL, 'oninit', function (this: Modal) {
    const tag = this.tag;

    this.livery = {
      colorDark: Stream<string>(tag.attribute<string | null>('liveryColorDark') || ''),
      textColor: Stream<string>(tag.attribute<string | null>('liveryTextColor') || ''),
      textColorDark: Stream<string>(tag.attribute<string | null>('liveryTextColorDark') || ''),
      locked: Stream<boolean>(!!tag.attribute<boolean>('liveryLocked')),
    };
  });

  extend(MODAL, 'fields', function (this: Modal, items: ItemList<unknown>) {
    items.add('livery', <TagColorFields color={this.color} livery={this.livery} />, 19);
  });

  extend(MODAL, 'submitData', function (this: Modal, data: Record<string, unknown>) {
    const l = this.livery;

    data.liveryColorDark = l.colorDark() || null;
    data.liveryTextColor = l.textColor() || null;
    data.liveryTextColorDark = l.textColorDark() || null;
    data.liveryLocked = l.locked();
  });
}
