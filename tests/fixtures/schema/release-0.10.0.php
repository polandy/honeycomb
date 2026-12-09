<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

$previous = require __DIR__ . '/release-0.9.0.php';

/** Release 0.10.0 added `honeycomb_album_done` by migration 000205: the rows of its predecessor plus one row of it. */
return [
	'migrations' => [...$previous['migrations'], '000205Date20261209120000'],
	'rows' => [
		...$previous['rows'],
		'honeycomb_album_done' => ['user_id' => 'alice', 'connection_id' => 'conn1', 'album_id' => 'album-1', 'done_at' => 1200, 'assets' => 25],
	],
];
