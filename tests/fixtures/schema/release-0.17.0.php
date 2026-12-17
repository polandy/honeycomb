<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

$previous = require __DIR__ . '/release-0.16.0.php';

/** Release 0.17.0 added `raws_kept_at` to `honeycomb_folder_done` by migration 000213: the rows of its predecessor, the done row with the new column. */
return [
	'migrations' => [...$previous['migrations'], '000213Date20261217120000'],
	'rows' => [
		...$previous['rows'],
		'honeycomb_folder_done' => [...$previous['rows']['honeycomb_folder_done'], 'raws_kept_at' => 300],
	],
];
