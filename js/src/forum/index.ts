import app from 'flarum/forum/app';
import { extend, override } from 'flarum/common/extend';
import DiscussionHero from 'flarum/forum/components/DiscussionHero';
import DiscussionListItem from 'flarum/forum/components/DiscussionListItem';
import IndexSidebar from 'flarum/forum/components/IndexSidebar';
import Tag from 'ext:flarum/tags/common/models/Tag';
import TagHero from 'ext:flarum/tags/forum/components/TagHero';
import sortTags from 'ext:flarum/tags/common/utils/sortTags';
import Painter from './Painter';
import type Mithril from 'mithril';

export { default as extend } from './extend';

app.initializers.add('ernestdefoe-livery', () => {
  const painter = new Painter();

  // Every renderer asks the tag for its color, so this one wrapper reaches
  // core's labels, tiles and heroes and every other extension's too.
  override(Tag.prototype, 'color', function (this: Tag, original: () => string | null) {
    return painter.paint(this, original());
  });

  // A discussion list item skips redraws until its discussion changes, so a
  // scheme switch on the same page (a theme's toggle, the system going dark)
  // would leave its tag labels in the old colors.
  extend(DiscussionListItem.prototype, 'oninit', function (this: DiscussionListItem) {
    this.subtree?.check(() => painter.version);
  });

  // The heroes and the tag's New Discussion button are colored by core
  // without a link to the tag, so they carry its slug for the text rule.
  extend(TagHero.prototype, 'view', function (this: TagHero, vdom: JSX.Element | null) {
    const tag = this.attrs.model;
    if (tag.color() && vdom?.attrs) (vdom.attrs as Record<string, unknown>)['data-livery'] = tag.slug();
  });

  extend(DiscussionHero.prototype, 'view', function (this: DiscussionHero, vdom: JSX.Element | null) {
    const tags = sortTags((this.attrs.discussion.tags() || []) as Tag[]);
    if (tags[0]?.color() && vdom?.attrs) (vdom.attrs as Record<string, unknown>)['data-livery'] = tags[0].slug();
  });

  extend(IndexSidebar.prototype, 'items', function (items) {
    const tag = app.currentTag();
    if (!tag?.color() || !items.has('newDiscussion')) return;

    const button = items.get('newDiscussion') as Mithril.Vnode<Record<string, unknown>>;
    if (button?.attrs) button.attrs['data-livery'] = tag.slug();
  });
});
