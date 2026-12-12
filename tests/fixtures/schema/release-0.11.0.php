<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

$previous = require __DIR__ . '/release-0.10.0.php';

/** Release 0.11.0 added `honeycomb_content_hashes` by migration 000207: the rows of its predecessor plus one row of it. */
return [
	'migrations' => [...$previous['migrations'], '000207Date20261212140000'],
	'rows' => [
		...$previous['rows'],
		'honeycomb_content_hashes' => ['file_id' => 4242, 'etag' => 'etag-4242', 'size' => 1048576, 'sha256' => 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'],
	],
];
