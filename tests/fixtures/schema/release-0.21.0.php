<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

$previous = require __DIR__ . '/release-0.20.0.php';

/** Release 0.21.0 added the column `edit` of `honeycomb_xmp_cache` by migration 000219: the rows of its predecessor, the cache row with an edit. */
return [
	'migrations' => [...$previous['migrations'], '000219Date20261224120000'],
	'rows' => [
		...$previous['rows'],
		'honeycomb_xmp_cache' => [...$previous['rows']['honeycomb_xmp_cache'], 'reader' => 4, 'edit' => '{"crs:Exposure2012":"+0.65","crs:HasSettings":"True"}'],
	],
];
