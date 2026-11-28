<?php

namespace ErnestDefoe\Livery\Api\Resource;

use Carbon\Carbon;
use ErnestDefoe\Livery\LiveryBatch;
use ErnestDefoe\Livery\LiveryTag;
use Flarum\Api\Context;
use Flarum\Api\Endpoint;
use Flarum\Api\Resource\AbstractDatabaseResource;
use Flarum\Api\Schema;
use Flarum\Api\Sort\SortColumn;
use Flarum\Foundation\ValidationException;
use Flarum\Locale\TranslatorInterface;
use Flarum\Tags\Tag;
use Illuminate\Contracts\Cache\LockProvider;
use Illuminate\Contracts\Cache\Repository as Cache;
use Illuminate\Database\ConnectionInterface;
use Tobyz\JsonApiServer\Context as OriginalContext;

/**
 * "Color every tag" changes (type `livery-batches`), admins only.
 *
 * - Create applies a list of tag colors in one transaction and keeps the
 *   values it replaced.
 * - Delete is Undo: it puts those values back. Only the newest change can be
 *   undone, so an undo never brings back colors a later change replaced, and
 *   a tag locked since then keeps its colors.
 * - Index lists the changes that can still be undone, newest first.
 *
 * @extends AbstractDatabaseResource<LiveryBatch>
 */
class LiveryBatchResource extends AbstractDatabaseResource
{
    /**
     * The most tags one change may recolor. A larger request is refused with
     * a message that says how to split it (lock tags, or color only the
     * uncolored ones), never cut short.
     */
    public const MAX_TAGS = 1000;

    public function __construct(
        protected ConnectionInterface $db,
        protected TranslatorInterface $translator,
        protected Cache $cache,
    ) {
    }

    public function type(): string
    {
        return 'livery-batches';
    }

    public function model(): string
    {
        return LiveryBatch::class;
    }

    public function endpoints(): array
    {
        return [
            Endpoint\Index::make()
                ->admin()
                ->defaultSort('-createdAt')
                ->paginate(LiveryBatch::KEEP, LiveryBatch::KEEP),
            Endpoint\Create::make()->authenticated()->admin(),
            Endpoint\Delete::make()->authenticated()->admin(),
        ];
    }

    public function fields(): array
    {
        return [
            Schema\DateTime::make('createdAt'),
            // Stored with the change, so listing changes never decodes their snapshots.
            Schema\Integer::make('tagCount')
                ->get(fn (LiveryBatch $batch) => $batch->tag_count),

            // The request's list of { id, color, colorDark, textColor, textColorDark }.
            Schema\Arr::make('changes')
                ->requiredOnCreate()
                ->writableOnCreate()
                ->visible(false)
                ->rule('array')
                ->set(function (LiveryBatch $batch, mixed $value) {
                    $batch->pendingChanges = is_array($value) ? array_values($value) : [];
                }),
        ];
    }

    public function sorts(): array
    {
        return [
            SortColumn::make('createdAt'),
        ];
    }

    /**
     * @param LiveryBatch $model
     * @param Context $context
     */
    public function create(object $model, OriginalContext $context): object
    {
        $changes = $this->validated($model->pendingChanges);

        return $this->locked(fn () => $this->db->transaction(function () use ($model, $context, $changes) {
            $ids = array_keys($changes);
            $tags = Tag::query()->whereIn('id', $ids)->pluck('color', 'id');
            $rows = LiveryTag::query()->whereIn('tag_id', $ids)->get()->keyBy('tag_id');

            foreach ($ids as $id) {
                if (! $tags->has($id)) {
                    $this->fail('unknown_tag');
                }

                if ($rows->get($id)?->locked) {
                    $this->fail('locked_tag');
                }
            }

            $snapshot = [];
            foreach ($ids as $id) {
                $row = $rows->get($id);
                $snapshot[] = [
                    'id' => $id,
                    'color' => $tags->get($id),
                    'colorDark' => $row?->color_dark,
                    'textColor' => $row?->text_color,
                    'textColorDark' => $row?->text_color_dark,
                ];
            }

            $this->write($changes);

            $model->snapshot = $snapshot;
            $model->tag_count = count($snapshot);
            $model->user_id = $context->getActor()->id;
            $model->created_at = Carbon::now();
            $model->save();

            // Only the newest few can be undone, so the rest go now: a fixed
            // cap of rows written only by this admin action, never a sweep.
            $keep = LiveryBatch::query()->orderByDesc('id')->limit(LiveryBatch::KEEP)->pluck('id');
            LiveryBatch::query()->whereNotIn('id', $keep)->delete();

            return $model;
        }));
    }

    /**
     * Undo: put back the values the change replaced, then forget it.
     *
     * @param LiveryBatch $model
     * @param Context $context
     */
    public function delete(object $model, OriginalContext $context): void
    {
        $this->locked(fn () => $this->db->transaction(function () use ($model) {
            // Another admin may have undone it a moment ago.
            if (! LiveryBatch::query()->whereKey($model->id)->exists()) {
                $this->fail('already_undone');
            }

            if (LiveryBatch::query()->where('id', '>', $model->id)->exists()) {
                $this->fail('undo_newest_first');
            }

            $previous = [];
            foreach ($model->snapshot ?? [] as $entry) {
                $previous[(int) $entry['id']] = $entry;
            }

            // A tag deleted since then has nothing to restore, and one locked
            // since then keeps the colors it was locked with.
            $locked = LiveryTag::query()->whereIn('tag_id', array_keys($previous))->where('locked', true)->pluck('tag_id')->all();
            $existing = Tag::query()->whereIn('id', array_keys($previous))->whereNotIn('id', $locked)->pluck('id')->all();

            $this->write(array_intersect_key($previous, array_flip($existing)));

            $model->delete();
        }));
    }

    /**
     * Each tag's values, keyed by tag id, every color lower-case. Refuses the
     * whole change if any value is not a color Livery can write safely.
     *
     * @param array<int, mixed> $input
     * @return array<int, array{color: string|null, colorDark: string|null, textColor: string|null, textColorDark: string|null}>
     */
    protected function validated(array $input): array
    {
        if ($input === []) {
            $this->fail('nothing_to_apply');
        }

        if (count($input) > self::MAX_TAGS) {
            $this->fail('too_many', ['max' => self::MAX_TAGS]);
        }

        $changes = [];

        foreach ($input as $item) {
            $id = is_array($item) ? filter_var($item['id'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]) : false;

            if ($id === false) {
                $this->fail('unknown_tag');
            }

            $entry = [];
            foreach (['color' => LiveryTag::HEX, 'colorDark' => LiveryTag::DARK, 'textColor' => LiveryTag::HEX, 'textColorDark' => LiveryTag::HEX] as $key => $pattern) {
                $value = $item[$key] ?? null;

                if ($value !== null && (! is_string($value) || ! preg_match($pattern, $value = strtolower($value)))) {
                    $this->fail('bad_color');
                }

                $entry[$key] = $value;
            }

            $changes[$id] = $entry;
        }

        return $changes;
    }

    /**
     * Write each tag's four values: core's color in one set-based CASE update
     * on `tags`, Livery's three in one upsert. Never a query per tag.
     *
     * The CASE update goes through the connection because Eloquent's update()
     * cannot bind values inside an expression. Every value is a placeholder,
     * and the table and columns are wrapped by the grammar, so the forum's
     * table prefix applies. An undo writes back core colors stored before
     * Livery, which core accepts as any text: bound, never interpolated.
     *
     * @param array<int, array{color: string|null, colorDark: string|null, textColor: string|null, textColorDark: string|null}> $changes
     */
    protected function write(array $changes): void
    {
        if ($changes === []) {
            return;
        }

        $grammar = $this->db->getQueryGrammar();
        $id = $grammar->wrap('id');
        $cases = [];
        $bindings = [];

        foreach ($changes as $tagId => $entry) {
            $cases[] = 'WHEN ? THEN ?';
            array_push($bindings, $tagId, $entry['color']);
        }

        $this->db->update(
            'UPDATE '.$grammar->wrapTable('tags').' SET '.$grammar->wrap('color').' = CASE '.$id.' '.implode(' ', $cases).' END'
            .' WHERE '.$id.' IN ('.implode(', ', array_fill(0, count($changes), '?')).')',
            [...$bindings, ...array_keys($changes)]
        );

        $rows = [];
        foreach ($changes as $tagId => $entry) {
            $rows[] = [
                'tag_id' => $tagId,
                'color_dark' => $entry['colorDark'],
                'text_color' => $entry['textColor'],
                'text_color_dark' => $entry['textColorDark'],
            ];
        }

        LiveryTag::query()->upsert($rows, ['tag_id'], ['color_dark', 'text_color', 'text_color_dark']);
    }

    /**
     * One change or undo at a time, so two admins can't snapshot or restore
     * over each other.
     *
     * 🚨 Never waits: this runs inside an admin's request, and blocking would
     * hold a PHP worker. A second change arriving meanwhile is refused with a
     * message and can simply be retried.
     *
     * @template T
     * @param callable(): T $callback
     * @return T
     */
    protected function locked(callable $callback): mixed
    {
        $store = $this->cache->getStore();

        if (! $store instanceof LockProvider) {
            return $callback();
        }

        $lock = $store->lock('livery-batches', 30);

        if (! $lock->get()) {
            $this->fail('busy');
        }

        try {
            return $callback();
        } finally {
            $lock->release();
        }
    }

    /** @param array<string, mixed> $params */
    protected function fail(string $key, array $params = []): never
    {
        throw new ValidationException(['changes' => $this->translator->trans("ernestdefoe-livery.api.$key", $params)]);
    }
}
