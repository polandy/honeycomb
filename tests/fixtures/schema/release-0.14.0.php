<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

$previous = require __DIR__ . '/release-0.13.0.php';

/** Release 0.14.0 added the `honeycomb_hash_failures` table by migration 000211: the rows of its predecessor plus one row of it. */
return [
	'migrations' => [...$previous['migrations'], '000211Date20261215120000'],
	'rows' => [
		...$previous['rows'],
		'honeycomb_hash_failures' => ['file_id' => 4243, 'kind' => 'content', 'etag' => 'etag-4243'],
	],
];
