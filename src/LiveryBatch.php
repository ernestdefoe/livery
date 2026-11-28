<?php

namespace ErnestDefoe\Livery;

use Carbon\Carbon;
use Flarum\Database\AbstractModel;

/**
 * One "color every tag" change and the values it replaced.
 *
 * @property int $id
 * @property int|null $user_id
 * @property array<int, array{id: int, color: string|null, colorDark: string|null, textColor: string|null, textColorDark: string|null}> $snapshot
 * @property int $tag_count
 * @property Carbon $created_at
 */
class LiveryBatch extends AbstractModel
{
    /** How many changes can be undone, newest first. */
    public const KEEP = 5;

    protected $table = 'livery_batches';

    public $timestamps = false;

    protected $casts = [
        'id' => 'integer',
        'user_id' => 'integer',
        'tag_count' => 'integer',
        'snapshot' => 'array',
        'created_at' => 'datetime',
    ];

    /**
     * The changes the request asked for, held on the model between the
     * resource's field setter and create(). A declared property, so Eloquent
     * never treats it as a column.
     *
     * @var array<int, array<string, mixed>>
     */
    public array $pendingChanges = [];
}
