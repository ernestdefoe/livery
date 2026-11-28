<?php

namespace ErnestDefoe\Livery\Api;

use ErnestDefoe\Livery\LiveryTag;
use Flarum\Api\Context;
use Flarum\Api\Schema;
use Flarum\Tags\Tag;
use Psr\Http\Message\ServerRequestInterface;
use WeakMap;

/**
 * Livery's values on every serialized tag: `liveryColorDark`,
 * `liveryTextColor`, `liveryTextColorDark`, and `liveryLocked` for admins.
 *
 * 🚨 Each getter queues its tag and returns a closure, which Flarum resolves
 * after every other getter in the document: the first one loads every queued
 * tag in ONE query, however many tags the page has (the tags page serializes
 * all of them at once). The state is keyed by the request in a WeakMap, never
 * kept on a long-lived object between requests.
 *
 * Every value is checked against a strict pattern before it is stored, because
 * the forum writes them into a stylesheet.
 */
class TagFields
{
    private const COLUMNS = ['color_dark', 'text_color', 'text_color_dark', 'locked'];

    /** @var WeakMap<ServerRequestInterface, array{queued: array<int, true>, rows: array<int, array<string, mixed>>}> */
    private WeakMap $byRequest;

    public function __construct()
    {
        $this->byRequest = new WeakMap();
    }

    /** @return array<int, Schema\Str|Schema\Boolean> */
    public function __invoke(): array
    {
        $admin = fn ($tag, Context $context) => $context->getActor()->isAdmin();

        return [
            Schema\Str::make('liveryColorDark')
                ->nullable()
                ->regex(LiveryTag::DARK.'i')
                ->writable($admin)
                ->get(fn (Tag $tag, Context $context) => $this->value($tag, $context, 'color_dark'))
                ->save(fn (Tag $tag, ?string $value) => $this->store($tag, 'color_dark', $value)),

            Schema\Str::make('liveryTextColor')
                ->nullable()
                ->regex(LiveryTag::HEX.'i')
                ->writable($admin)
                ->get(fn (Tag $tag, Context $context) => $this->value($tag, $context, 'text_color'))
                ->save(fn (Tag $tag, ?string $value) => $this->store($tag, 'text_color', $value)),

            Schema\Str::make('liveryTextColorDark')
                ->nullable()
                ->regex(LiveryTag::HEX.'i')
                ->writable($admin)
                ->get(fn (Tag $tag, Context $context) => $this->value($tag, $context, 'text_color_dark'))
                ->save(fn (Tag $tag, ?string $value) => $this->store($tag, 'text_color_dark', $value)),

            // Only the admin pages use the lock, so only admins see it.
            Schema\Boolean::make('liveryLocked')
                ->visible($admin)
                ->writable($admin)
                ->get(function (Tag $tag, Context $context) {
                    // Queued now with the others, read when the document resolves.
                    $locked = $this->value($tag, $context, 'locked');

                    return fn () => (bool) $locked();
                })
                ->save(fn (Tag $tag, ?bool $value) => $this->store($tag, 'locked', (bool) $value)),
        ];
    }

    /** A deferred value: the closure runs after every tag in the document has been queued. */
    private function value(Tag $tag, Context $context, string $column): \Closure
    {
        $request = $context->request;
        $state = $this->byRequest[$request] ?? ['queued' => [], 'rows' => []];

        if (! isset($state['rows'][$tag->id])) {
            $state['queued'][$tag->id] = true;
        }

        $this->byRequest[$request] = $state;

        return function () use ($request, $tag, $column) {
            $state = $this->byRequest[$request];

            if ($state['queued']) {
                $ids = array_keys($state['queued']);
                $found = LiveryTag::query()->whereIn('tag_id', $ids)->get()->keyBy('tag_id');

                foreach ($ids as $id) {
                    $state['rows'][$id] = $found->has($id) ? $found->get($id)->only(self::COLUMNS) : [];
                }

                $state['queued'] = [];
                $this->byRequest[$request] = $state;
            }

            return $state['rows'][$tag->id][$column] ?? null;
        };
    }

    /** One column of one tag, inserting its row if it has none: one query. */
    private function store(Tag $tag, string $column, string|bool|null $value): void
    {
        if (is_string($value)) {
            $value = strtolower($value);
        }

        LiveryTag::query()->upsert([['tag_id' => $tag->id, $column => $value]], ['tag_id'], [$column]);
    }
}
