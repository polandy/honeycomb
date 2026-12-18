<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

$previous = require __DIR__ . '/release-0.17.0.php';

/** Release 0.18.0 added the `honeycomb_folder_kinds`, `honeycomb_pair_rules` and `honeycomb_cleanup_log` tables by migrations 000216 to 000218: the rows of its predecessor, one folder-kind override, one pair rule and one cleanup log entry. */
return [
	'migrations' => [...$previous['migrations'], '000216Date20261218140000', '000217Date20261218160000', '000218Date20261219120000'],
	'rows' => [
		...$previous['rows'],
		'honeycomb_folder_kinds' => ['user_id' => 'alice', 'folder_id' => 4245, 'kind' => 'backup'],
		'honeycomb_pair_rules' => ['user_id' => 'alice', 'folder_id' => 4245, 'partner_id' => 4246, 'keep_id' => 4245, 'position' => 0],
		'honeycomb_cleanup_log' => ['user_id' => 'alice', 'run_id' => 'abcdefgh12345678', 'lead_id' => 4247, 'file_id' => 4247, 'folder_id' => 4246, 'folder' => 'Photos/Backup', 'bytes' => 2048, 'recorded_at' => 1766145600, 'state' => 0],
	],
];
