<?php

namespace ErnestDefoe\Livery\Tests\integration\api;

use ErnestDefoe\Livery\LiveryBatch;
use ErnestDefoe\Livery\LiveryTag;
use Flarum\Tags\Tag;
use Flarum\Testing\integration\RetrievesAuthorizedUsers;
use Flarum\Testing\integration\TestCase;
use Flarum\User\User;
use Illuminate\Database\ConnectionInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;

class LiveryTest extends TestCase
{
    use RetrievesAuthorizedUsers;

    protected function setUp(): void
    {
        parent::setUp();

        $this->extension('flarum-tags', 'ernestdefoe-livery');

        $this->prepareDatabase([
            User::class => [$this->normalUser()],
            Tag::class => [
                ['id' => 1, 'name' => 'General', 'slug' => 'general', 'position' => 0, 'parent_id' => null, 'color' => '#e74c3c'],
                ['id' => 2, 'name' => 'Support', 'slug' => 'support', 'position' => 1, 'parent_id' => null, 'color' => null],
                ['id' => 3, 'name' => 'Staff', 'slug' => 'staff-room', 'position' => 2, 'parent_id' => null, 'is_restricted' => true, 'color' => '#123456'],
            ],
            LiveryTag::class => [
                ['tag_id' => 3, 'color_dark' => '#654321', 'text_color' => '#ffffff', 'text_color_dark' => null, 'locked' => false],
            ],
        ]);
    }

    /** @return array{0: int, 1: array<string, mixed>} */
    private function api(string $method, string $path, ?int $actor = 1, ?array $body = null): array
    {
        $request = $this->request($method, $path, $actor ? ['authenticatedAs' => $actor] + ($body ? ['json' => $body] : []) : ($body ? ['json' => $body] : []));
        $response = $this->send($request);

        return [$response->getStatusCode(), json_decode((string) $response->getBody(), true) ?? []];
    }

    private function patchTag(int $id, array $attributes, int $actor = 1): array
    {
        return $this->api('PATCH', "/api/tags/$id", $actor, ['data' => ['type' => 'tags', 'id' => (string) $id, 'attributes' => $attributes]]);
    }

    private function batch(array $changes, int $actor = 1): array
    {
        return $this->api('POST', '/api/livery-batches', $actor, ['data' => ['type' => 'livery-batches', 'attributes' => ['changes' => $changes]]]);
    }

    private function row(int $tagId): ?LiveryTag
    {
        return LiveryTag::query()->find($tagId);
    }

    #[Test]
    public function an_admin_sets_a_tags_livery_values_and_they_are_stored_lower_case(): void
    {
        [$status, $doc] = $this->patchTag(1, [
            'liveryColorDark' => '#AABBCC',
            'liveryTextColor' => '#111111',
            'liveryTextColorDark' => '#FFFFFF',
            'liveryLocked' => true,
        ]);

        $this->assertSame(200, $status, json_encode($doc));
        $this->assertSame('#aabbcc', $doc['data']['attributes']['liveryColorDark']);
        $this->assertSame('#ffffff', $doc['data']['attributes']['liveryTextColorDark']);
        $this->assertTrue($doc['data']['attributes']['liveryLocked']);

        $row = $this->row(1);
        $this->assertSame('#aabbcc', $row->color_dark);
        $this->assertSame('#111111', $row->text_color);
        $this->assertTrue($row->locked);
    }

    #[Test]
    public function the_dark_color_also_takes_auto_and_same(): void
    {
        $this->assertSame(200, $this->patchTag(1, ['liveryColorDark' => 'auto'])[0]);
        $this->assertSame('auto', $this->row(1)->color_dark);

        $this->assertSame(200, $this->patchTag(1, ['liveryColorDark' => 'same'])[0]);
        $this->assertSame('same', $this->row(1)->color_dark);

        $this->assertSame(200, $this->patchTag(1, ['liveryColorDark' => null])[0]);
        $this->assertNull($this->row(1)->color_dark);
    }

    /** Every value ends up in a stylesheet: anything but a plain hex color is refused. */
    #[Test]
    #[DataProvider('unsafeValues')]
    public function a_value_that_is_not_a_hex_color_is_refused(string $field, string $value): void
    {
        [$status] = $this->patchTag(1, [$field => $value]);

        $this->assertSame(422, $status);
        $this->assertNull($this->row(1));
    }

    public static function unsafeValues(): array
    {
        return [
            'name' => ['liveryTextColor', 'red'],
            'closing brace' => ['liveryTextColor', '#fff;}'],
            'url' => ['liveryTextColorDark', 'url(x)'],
            'not hex' => ['liveryTextColor', '#12345g'],
            'short hex' => ['liveryTextColor', '#fff'],
            'injection in dark' => ['liveryColorDark', 'auto;}body{display:none'],
            'newline' => ['liveryColorDark', "#aabbcc\n}"],
        ];
    }

    #[Test]
    public function guests_see_the_colors_but_not_the_lock(): void
    {
        [$status, $doc] = $this->api('GET', '/api/tags', null);

        $this->assertSame(200, $status);
        $tags = collect($doc['data'])->keyBy('id');
        $this->assertArrayHasKey('liveryColorDark', $tags['1']['attributes']);
        $this->assertArrayNotHasKey('liveryLocked', $tags['1']['attributes']);
        // A restricted tag is not listed at all, so neither are its colors.
        $this->assertFalse($tags->has('3'));
    }

    #[Test]
    public function a_member_cannot_write_livery_values(): void
    {
        [$status] = $this->patchTag(1, ['liveryTextColor' => '#000000'], 2);

        $this->assertContains($status, [401, 403]);
        $this->assertNull($this->row(1));
    }

    #[Test]
    public function the_tags_list_reads_livery_in_one_query_however_many_tags(): void
    {
        $counts = [];
        foreach ([1, 20] as $n) {
            $extra = [];
            for ($i = 0; $i < $n; $i++) {
                $id = 100 + $i + ($n * 100);
                $extra[] = ['id' => $id, 'name' => "T$id", 'slug' => "t$id", 'position' => $id, 'parent_id' => null, 'color' => '#336699'];
            }
            $this->prepareDatabase([Tag::class => $extra]);

            /** @var ConnectionInterface $db */
            $db = $this->app()->getContainer()->make(ConnectionInterface::class);
            $db->flushQueryLog();
            $db->enableQueryLog();
            [$status] = $this->api('GET', '/api/tags', 1);
            $db->disableQueryLog();

            $this->assertSame(200, $status);
            $counts[$n] = count(array_filter($db->getQueryLog(), fn ($q) => str_contains($q['query'], 'livery_tags')));
        }

        $this->assertSame(1, $counts[1]);
        $this->assertSame($counts[1], $counts[20]);
    }

    /** The padlock on the Color every tag page: one PATCH locks, the next unlocks, nothing else moves. */
    #[Test]
    public function the_lock_toggles_with_one_request_each_way_and_keeps_the_other_values(): void
    {
        /** @var ConnectionInterface $db */
        $db = $this->app()->getContainer()->make(ConnectionInterface::class);

        foreach ([3, 1] as $id) { // 3 has a Livery row already, 1 has none yet
            foreach ([true, false] as $locked) {
                $db->flushQueryLog();
                $db->enableQueryLog();
                [$status, $doc] = $this->patchTag($id, ['liveryLocked' => $locked]);
                $db->disableQueryLog();

                $this->assertSame(200, $status, json_encode($doc));
                $this->assertSame($locked, $doc['data']['attributes']['liveryLocked']);
                $this->assertSame($locked, $this->row($id)->locked);

                $livery = array_filter($db->getQueryLog(), fn ($q) => str_contains($q['query'], 'livery_tags'));
                $writes = array_filter($livery, fn ($q) => ! preg_match('/^\s*select/i', $q['query']));
                $this->assertCount(1, $writes, 'one write per toggle');
                $this->assertLessThanOrEqual(2, count($livery), 'one write and one read');
            }
        }

        // Locking touched nothing else: the tag's colors and its other Livery values are as they were.
        $this->assertSame('#123456', Tag::query()->find(3)->color);
        $this->assertSame('#654321', $this->row(3)->color_dark);
        $this->assertSame('#ffffff', $this->row(3)->text_color);
        $this->assertSame('#e74c3c', Tag::query()->find(1)->color);
        $this->assertNull($this->row(1)->color_dark);
    }

    #[Test]
    public function a_tag_locked_from_the_page_is_skipped_by_color_every_tag_until_unlocked(): void
    {
        $this->patchTag(1, ['liveryLocked' => true]);
        $this->assertSame(422, $this->batch([['id' => 1, 'color' => '#000000']])[0]);
        $this->assertSame('#e74c3c', Tag::query()->find(1)->color);

        $this->patchTag(1, ['liveryLocked' => false]);
        $this->assertSame(201, $this->batch([['id' => 1, 'color' => '#000000']])[0]);
        $this->assertSame('#000000', Tag::query()->find(1)->color);
    }

    #[Test]
    public function a_member_cannot_lock_a_tag(): void
    {
        [$status] = $this->patchTag(1, ['liveryLocked' => true], 2);

        $this->assertContains($status, [401, 403]);
        $this->assertNull($this->row(1));
    }

    #[Test]
    public function a_batch_recolors_tags_and_undo_puts_everything_back(): void
    {
        [$status, $doc] = $this->batch([
            ['id' => 1, 'color' => '#336699', 'colorDark' => 'auto', 'textColor' => null, 'textColorDark' => null],
            ['id' => 2, 'color' => '#AA3300', 'colorDark' => null, 'textColor' => null, 'textColorDark' => null],
            ['id' => 3, 'color' => '#00aa55', 'colorDark' => null, 'textColor' => null, 'textColorDark' => null],
        ]);

        $this->assertSame(201, $status, json_encode($doc));
        $this->assertSame(3, $doc['data']['attributes']['tagCount']);
        $this->assertSame('#336699', Tag::query()->find(1)->color);
        $this->assertSame('#aa3300', Tag::query()->find(2)->color);
        $this->assertSame('auto', $this->row(1)->color_dark);
        $this->assertNull($this->row(3)->text_color);

        [$status] = $this->api('DELETE', '/api/livery-batches/'.$doc['data']['id']);
        $this->assertSame(204, $status);

        $this->assertSame('#e74c3c', Tag::query()->find(1)->color);
        $this->assertNull(Tag::query()->find(2)->color);
        $this->assertSame('#123456', Tag::query()->find(3)->color);
        $this->assertSame('#654321', $this->row(3)->color_dark);
        $this->assertSame('#ffffff', $this->row(3)->text_color);
        $this->assertNull($this->row(1)->color_dark);
        $this->assertSame(0, LiveryBatch::query()->count());
    }

    /** Core accepts any text as a color; an undo writes it back verbatim and safely. */
    #[Test]
    public function undo_restores_an_odd_core_color_exactly(): void
    {
        $this->app();
        $odd = "red'); DELETE FROM tags; --";
        Tag::query()->where('id', 1)->update(['color' => $odd]);

        [, $doc] = $this->batch([['id' => 1, 'color' => '#000000', 'colorDark' => null, 'textColor' => null, 'textColorDark' => null]]);
        $this->api('DELETE', '/api/livery-batches/'.$doc['data']['id']);

        $this->assertSame($odd, Tag::query()->find(1)->color);
        $this->assertSame(3, Tag::query()->count());
    }

    #[Test]
    public function a_locked_tag_refuses_the_whole_batch(): void
    {
        $this->app();
        LiveryTag::query()->where('tag_id', 3)->update(['locked' => true]);

        [$status] = $this->batch([
            ['id' => 1, 'color' => '#336699'],
            ['id' => 3, 'color' => '#00aa55'],
        ]);

        $this->assertSame(422, $status);
        $this->assertSame('#e74c3c', Tag::query()->find(1)->color);
        $this->assertSame(0, LiveryBatch::query()->count());
    }

    #[Test]
    #[DataProvider('badBatches')]
    public function a_bad_batch_changes_nothing(array $changes): void
    {
        [$status] = $this->batch($changes);

        $this->assertSame(422, $status);
        $this->assertSame('#e74c3c', Tag::query()->find(1)->color);
    }

    public static function badBatches(): array
    {
        return [
            'unknown tag' => [[['id' => 1, 'color' => '#336699'], ['id' => 999, 'color' => '#336699']]],
            'bad color' => [[['id' => 1, 'color' => 'red']]],
            'bad dark' => [[['id' => 1, 'color' => '#336699', 'colorDark' => 'url(x)']]],
            'no id' => [[['color' => '#336699']]],
            'empty' => [[]],
        ];
    }

    #[Test]
    public function only_the_newest_change_can_be_undone_and_five_are_kept(): void
    {
        $ids = [];
        for ($i = 0; $i < 7; $i++) {
            [, $doc] = $this->batch([['id' => 1, 'color' => sprintf('#0000%02x', $i)]]);
            $ids[] = $doc['data']['id'];
        }

        $this->assertSame(5, LiveryBatch::query()->count());

        [$status, $doc] = $this->api('GET', '/api/livery-batches');
        $this->assertSame(200, $status);
        $this->assertSame(array_reverse(array_slice($ids, 2)), array_column($doc['data'], 'id'));

        // An older one first is refused.
        $this->assertSame(422, $this->api('DELETE', '/api/livery-batches/'.$ids[4])[0]);

        $this->assertSame(204, $this->api('DELETE', '/api/livery-batches/'.$ids[6])[0]);
        $this->assertSame('#000005', Tag::query()->find(1)->color);
    }

    #[Test]
    public function more_tags_than_one_change_allows_is_refused_with_a_message(): void
    {
        $changes = array_fill(0, 1001, ['id' => 1, 'color' => '#000000']);

        [$status, $doc] = $this->batch($changes);

        $this->assertSame(422, $status);
        $this->assertSame($this->trans('too_many', ['max' => 1000]), $doc['errors'][0]['detail']);
        $this->assertSame('#e74c3c', Tag::query()->find(1)->color);
    }

    /** About 100 bytes of snapshot per tag: 800 tags overflow a MySQL TEXT column. */
    #[Test]
    public function a_change_to_hundreds_of_tags_can_be_undone(): void
    {
        $many = [];
        for ($id = 1000; $id < 1800; $id++) {
            $many[] = ['id' => $id, 'name' => "Tag $id", 'slug' => "tag-$id", 'position' => $id, 'parent_id' => null, 'color' => '#123abc'];
        }
        $this->prepareDatabase([Tag::class => $many]);

        [$status, $doc] = $this->batch(array_map(fn ($t) => ['id' => $t['id'], 'color' => '#000000', 'colorDark' => 'auto'], $many));
        $this->assertSame(201, $status, json_encode($doc));

        [$status, $list] = $this->api('GET', '/api/livery-batches');
        $this->assertSame(200, $status);
        $this->assertSame(800, $list['data'][0]['attributes']['tagCount']);

        $this->assertSame(204, $this->api('DELETE', '/api/livery-batches/'.$doc['data']['id'])[0]);
        $this->assertSame(800, Tag::query()->where('color', '#123abc')->count());
    }

    #[Test]
    public function undo_leaves_a_tag_locked_since_then_alone(): void
    {
        [, $doc] = $this->batch([
            ['id' => 1, 'color' => '#336699'],
            ['id' => 2, 'color' => '#aa3300'],
        ]);

        // Locked after the change: its new colors are now the ones to keep.
        $this->patchTag(2, ['liveryLocked' => true]);

        $this->assertSame(204, $this->api('DELETE', '/api/livery-batches/'.$doc['data']['id'])[0]);
        $this->assertSame('#e74c3c', Tag::query()->find(1)->color);
        $this->assertSame('#aa3300', Tag::query()->find(2)->color);
    }

    #[Test]
    public function members_and_guests_cannot_use_batches(): void
    {
        $this->assertContains($this->batch([['id' => 1, 'color' => '#000000']], 2)[0], [401, 403]);
        $this->assertContains($this->api('GET', '/api/livery-batches', 2)[0], [401, 403]);
        $this->assertContains($this->api('POST', '/api/livery-batches', null, ['data' => ['type' => 'livery-batches', 'attributes' => ['changes' => [['id' => 1, 'color' => '#000000']]]]])[0], [400, 401, 403]);
        $this->assertSame('#e74c3c', Tag::query()->find(1)->color);
    }

    #[Test]
    public function deleting_a_tag_takes_its_livery_row(): void
    {
        $this->assertSame(204, $this->api('DELETE', '/api/tags/3')[0]);
        $this->assertNull($this->row(3));
    }

    /** A message as the forum renders it: the raw key on Flarum 2.0 (no strings loaded in tests), the English sentence on 2.x (default-language fallback). */
    private function trans(string $key, array $params = []): string
    {
        return $this->app()->getContainer()->make('translator')->trans('ernestdefoe-livery.api.'.$key, $params);
    }
}
