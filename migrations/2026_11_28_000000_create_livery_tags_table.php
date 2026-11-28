<?php

use Flarum\Database\Migration;
use Illuminate\Database\Schema\Blueprint;

/*
 * Livery's values for a tag, in a table of its own keyed on the tag rather
 * than columns on `tags`: the foreign key clears a row when its tag goes, and
 * uninstalling drops one table without touching core's.
 *
 * color_dark holds '#rrggbb', 'auto' or 'same' (null = the forum default);
 * the text colors hold '#rrggbb' (null = automatic).
 */
return Migration::createTable('livery_tags', function (Blueprint $table) {
    $table->unsignedInteger('tag_id')->primary();
    $table->string('color_dark', 7)->nullable();
    $table->string('text_color', 7)->nullable();
    $table->string('text_color_dark', 7)->nullable();
    $table->boolean('locked')->default(false);

    $table->foreign('tag_id')->references('id')->on('tags')->cascadeOnDelete();
});
