<?php

/*
 * Livery for Flarum 2: colors for every tag, readable in light and dark.
 *
 * Core's tag color stays the one source of truth for light mode. Livery adds
 * a dark-mode color, a text color for each mode and a lock per tag, plus an
 * admin page that colors every tag at once with a preview and an undo.
 */

use ErnestDefoe\Livery\Api\Resource\LiveryBatchResource;
use ErnestDefoe\Livery\Api\TagFields;
use ErnestDefoe\Livery\Listener\ForgetDeletedTag;
use Flarum\Extend;
use Flarum\Tags\Api\Resource\TagResource;
use Flarum\Tags\Event\Deleting;

return [
    (new Extend\Frontend('forum'))
        ->js(__DIR__.'/js/dist/forum.js'),

    (new Extend\Frontend('admin'))
        ->js(__DIR__.'/js/dist/admin.js')
        ->css(__DIR__.'/less/admin.less'),

    new Extend\Locales(__DIR__.'/locale'),

    // The dark color, both text colors and the lock, on every tag.
    (new Extend\ApiResource(TagResource::class))
        ->fields(TagFields::class),

    // One "color every tag" change, so it can be undone.
    new Extend\ApiResource(LiveryBatchResource::class),

    (new Extend\Event())
        ->listen(Deleting::class, ForgetDeletedTag::class),

    // Literal keys: extend.php is read during deploys, when a class may not load yet.
    (new Extend\Settings())
        ->default('ernestdefoe-livery.dark_mode', 'same')
        ->default('ernestdefoe-livery.auto_text', true)
        ->serializeToForum('liveryDarkMode', 'ernestdefoe-livery.dark_mode')
        ->serializeToForum('liveryAutoText', 'ernestdefoe-livery.auto_text', 'boolval'),
];
