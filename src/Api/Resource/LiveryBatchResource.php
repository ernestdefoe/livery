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
use Flarum\Tags\Tag;
use Illuminate\Database\ConnectionInterface;
use Illuminate\Database\Query\Expression;
use Symfony\Contracts\Translation\TranslatorInterface;
use Tobyz\JsonApiServer\Context as OriginalContext;

/**
 * "Color every tag" changes (type `livery-batches`), admins only.
 *
 * - Create applies a list of tag colors in one transaction and keeps the
 *   values it replaced.
 * - Delete is Undo: it puts those values back. Only the newest change can be
 *   undone, so an undo never brings back colors a later change replaced.
 * - Index lists the changes that can still be undone, newest first.
 *
 * @extends AbstractDatabaseResource<LiveryBatch>
 */
class LiveryBatchResource extends AbstractDatabaseResource
{
    /** A forum with more tags than this colors them in more than one go. */
    public const MAX_TAGS = 1000;

    public function __construct(
        protected ConnectionInterface $db,
        protected TranslatorInterface $translator,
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
            Schema\Integer::make('tagCount')
                ->get(fn (LiveryBatch $batch) => count($batch->snapshot)),

            // The request's list of { id, color, colorDark, textColor, textColorDark }.
            Schema\Arr::make('changes')
                ->requiredOnCreate()
                ->writableOnCreate()
                ->visible(false)
                ->rule('array')
                ->rule('min:1')
                ->rule('max:'.self::MAX_TAGS)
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

        return $this->db->transaction(function () use ($model, $context, $changes) {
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
            $model->user_id = $context->getActor()->id;
            $model->created_at = Carbon::now();
            $model->save();

            // Only the newest few can be undone, so the rest go now: a fixed
            // cap of rows written only by this admin action, never a sweep.
            $keep = LiveryBatch::query()->orderByDesc('id')->limit(LiveryBatch::KEEP)->pluck('id');
            LiveryBatch::query()->whereNotIn('id', $keep)->delete();

            return $model;
        });
    }

    /**
     * Undo: put back the values the change replaced, then forget it.
     *
     * @param LiveryBatch $model
     * @param Context $context
     */
    public function delete(object $model, OriginalContext $context): void
    {
        if (LiveryBatch::query()->where('id', '>', $model->id)->exists()) {
            $this->fail('undo_newest_first');
        }

        $this->db->transaction(function () use ($model) {
            $previous = [];
            foreach ($model->snapshot as $entry) {
                $previous[(int) $entry['id']] = $entry;
            }

            // A tag deleted since then has nothing to restore.
            $existing = Tag::query()->whereIn('id', array_keys($previous))->pluck('id')->all();

            $this->write(array_intersect_key($previous, array_flip($existing)));

            $model->delete();
        });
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
        $changes = [];

        foreach ($input as $item) {
            if (! is_array($item) || ! isset($item['id']) || ! is_numeric($item['id'])) {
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

            $changes[(int) $item['id']] = $entry;
        }

        return $changes;
    }

    /**
     * Write each tag's four values: core's color in one CASE update, Livery's
     * three in one upsert. Never a query per tag.
     *
     * 🚨 The CASE values are quoted by the driver, not trusted: an undo writes
     * back core colors that were stored before Livery, and core accepts any text
     * up to 50 characters there.
     *
     * @param array<int, array{color: string|null, colorDark: string|null, textColor: string|null, textColorDark: string|null}> $changes
     */
    protected function write(array $changes): void
    {
        if ($changes === []) {
            return;
        }

        $query = Tag::query();
        $pdo = $this->db->getPdo();
        $case = 'CASE '.$query->getQuery()->getGrammar()->wrap('id');

        foreach ($changes as $id => $entry) {
            $case .= ' WHEN '.(int) $id.' THEN '.($entry['color'] === null ? 'NULL' : $pdo->quote($entry['color']));
        }

        $query->whereIn('id', array_keys($changes))->update(['color' => new Expression($case.' END')]);

        $rows = [];
        foreach ($changes as $id => $entry) {
            $rows[] = [
                'tag_id' => $id,
                'color_dark' => $entry['colorDark'],
                'text_color' => $entry['textColor'],
                'text_color_dark' => $entry['textColorDark'],
            ];
        }

        LiveryTag::query()->upsert($rows, ['tag_id'], ['color_dark', 'text_color', 'text_color_dark']);
    }

    protected function fail(string $key): never
    {
        throw new ValidationException(['changes' => $this->translator->trans("ernestdefoe-livery.api.$key")]);
    }
}
