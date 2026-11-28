<?php

namespace ErnestDefoe\Livery\Listener;

use ErnestDefoe\Livery\LiveryTag;
use Flarum\Tags\Event\Deleting;

/**
 * A deleted tag's Livery row goes with it. The foreign key normally does
 * this, but SQLite enforces foreign keys only on connections that switch them
 * on (Flarum's installer does; other setups, like flarum/testing's, don't), so
 * the row is also removed here, on every driver.
 */
class ForgetDeletedTag
{
    public function handle(Deleting $event): void
    {
        LiveryTag::query()->where('tag_id', $event->tag->id)->delete();
    }
}
