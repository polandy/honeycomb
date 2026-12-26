<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

$previous = require __DIR__ . '/release-0.20.0.php';

/** Release 0.21.0 added the columns `edit` of `honeycomb_xmp_cache` (000219) and `preview_sidecars` of `honeycomb_folder_summary` (000220) and the table `honeycomb_selfolders_runs` (000221): the rows of its predecessor, with an edit, a preview's sidecar and a scan run. */
return [
	'migrations' => [...$previous['migrations'], '000219Date20261224120000', '000220Date20261225120000', '000221Date20261226120000'],
	'rows' => [
		...$previous['rows'],
		'honeycomb_xmp_cache' => [...$previous['rows']['honeycomb_xmp_cache'], 'reader' => 4, 'edit' => '{"crs:Exposure2012":"+0.65","crs:HasSettings":"True"}'],
		'honeycomb_folder_summary' => [...$previous['rows']['honeycomb_folder_summary'], 'preview_sidecars' => '4,,5'],
		'honeycomb_selfolders_runs' => ['user_id' => 'alice', 'kind' => 'scan', 'run_id' => 'scan1', 'state' => 'running', 'asked' => 'paused', 'failures' => 1, 'lease_token' => 'worker1', 'lease_until' => 1_800_000_300],
	],
];
