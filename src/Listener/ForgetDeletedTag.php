<?php

namespace ErnestDefoe\Livery\Listener;

use ErnestDefoe\Livery\LiveryTag;
use Flarum\Tags\Event\Deleting;

/**
 * A deleted tag's Livery row goes with it. The foreign key does this on MySQL
 * and PostgreSQL; SQLite does not enforce foreign keys unless asked, so the
 * row is removed here on every driver.
 */
class ForgetDeletedTag
{
    public function handle(Deleting $event): void
    {
        LiveryTag::query()->where('tag_id', $event->tag->id)->delete();
    }
}
