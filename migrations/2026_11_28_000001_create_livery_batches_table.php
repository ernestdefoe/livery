<?php

use Flarum\Database\Migration;
use Illuminate\Database\Schema\Blueprint;

/*
 * The last few "color every tag" changes, each holding the values it
 * replaced, so the newest can be undone. Pruned to five on every change.
 */
return Migration::createTable('livery_batches', function (Blueprint $table) {
    $table->increments('id');
    $table->unsignedInteger('user_id')->nullable();
    $table->mediumText('snapshot');
    $table->unsignedInteger('tag_count')->default(0);
    $table->dateTime('created_at');

    $table->foreign('user_id')->references('id')->on('users')->nullOnDelete();
});
