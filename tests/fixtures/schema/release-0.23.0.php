<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

$previous = require __DIR__ . '/release-0.22.0.php';

/** Release 0.23.0 added the columns `kind_rule` and `seen_at` of `honeycomb_immich_assets` (000224): the rows of its predecessor, with a classified asset. */
return [
	'migrations' => [...$previous['migrations'], '000224Date20261229120000'],
	'rows' => [
		...$previous['rows'],
		'honeycomb_immich_assets' => [...$previous['rows']['honeycomb_immich_assets'], 'kind' => 'screenshot', 'kind_rule' => 'screenshot-name', 'seen_at' => 1765000060],
	],
];
