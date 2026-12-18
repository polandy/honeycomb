<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

$previous = require __DIR__ . '/release-0.16.0.php';

/** Release 0.17.0 added `raws_kept_at` to `honeycomb_folder_done` by migration 000213 the `honeycomb_save_order` table by migration 000214 and `kind` to `honeycomb_selfolders_folders` by migration 000215: the rows of its predecessor, the done row and the selection folder row with the new column, and one save order row. */
return [
	'migrations' => [...$previous['migrations'], '000213Date20261217120000', '000214Date20261217140000', '000215Date20261218120000'],
	'rows' => [
		...$previous['rows'],
		'honeycomb_folder_done' => [...$previous['rows']['honeycomb_folder_done'], 'raws_kept_at' => 300],
		'honeycomb_selfolders_folders' => [...$previous['rows']['honeycomb_selfolders_folders'], 'kind' => 'slideshow'],
		'honeycomb_save_order' => ['file_id' => 4244, 'session' => '0123456789abcdef0123456789abcdef', 'seq' => 3, 'seen_at' => 1765972800],
	],
];
