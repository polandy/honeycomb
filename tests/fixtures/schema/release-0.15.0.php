<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

$previous = require __DIR__ . '/release-0.14.0.php';

/** Release 0.15.0 added the `honeycomb_copy_jobs` and `honeycomb_copy_items` tables by migration 000212: the rows of its predecessor plus one row of each. */
return [
	'migrations' => [...$previous['migrations'], '000212Date20261216120000'],
	'rows' => [
		...$previous['rows'],
		'honeycomb_copy_jobs' => ['user_id' => 'alice', 'target' => '/Photos/Copy', 'target_id' => 4242, 'mode' => 'pairs', 'conflict' => 'skip', 'write_decisions' => false, 'permanent' => false, 'state' => 'queued', 'reason' => null, 'total' => 1, 'lease_until' => null, 'created_at' => 1765886400, 'updated_at' => 1765886400],
		'honeycomb_copy_items' => ['job_id' => 1, 'user_id' => 'alice', 'position' => 0, 'files' => '/Photos/a.jpg', 'xmp' => null, 'result' => 'pending', 'outcomes' => null, 'created' => null],
	],
];
