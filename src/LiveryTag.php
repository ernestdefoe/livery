<?php

namespace ErnestDefoe\Livery;

use Flarum\Database\AbstractModel;

/**
 * Livery's values for one tag. A tag with no row uses every default.
 *
 * @property int $tag_id
 * @property string|null $color_dark '#rrggbb', 'auto' or 'same'; null = the forum default
 * @property string|null $text_color '#rrggbb'; null = automatic
 * @property string|null $text_color_dark '#rrggbb'; null = automatic
 * @property bool $locked
 */
class LiveryTag extends AbstractModel
{
    /** Every value Livery writes into a stylesheet is one of these, checked before it is stored. */
    public const HEX = '/^#[0-9a-f]{6}$/';

    public const DARK = '/^(#[0-9a-f]{6}|auto|same)$/';

    protected $table = 'livery_tags';

    protected $primaryKey = 'tag_id';

    public $incrementing = false;

    public $timestamps = false;

    protected $fillable = ['tag_id', 'color_dark', 'text_color', 'text_color_dark', 'locked'];

    protected $casts = [
        'tag_id' => 'integer',
        'locked' => 'boolean',
    ];
}
