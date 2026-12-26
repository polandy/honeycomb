<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

$previous = require __DIR__ . '/release-0.21.0.php';

/** Release 0.22.0 added the table `honeycomb_selfolders_runs` (000221): the rows of its predecessor, with a scan run. */
return [
	'migrations' => [...$previous['migrations'], '000221Date20261226120000'],
	'rows' => [
		...$previous['rows'],
		'honeycomb_selfolders_runs' => ['user_id' => 'alice', 'kind' => 'scan', 'run_id' => 'scan1', 'state' => 'running', 'asked' => 'paused', 'failures' => 1, 'lease_token' => 'worker1', 'lease_until' => 1_800_000_300],
	],
];
