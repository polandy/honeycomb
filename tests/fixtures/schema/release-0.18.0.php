<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

$previous = require __DIR__ . '/release-0.17.0.php';

/** Release 0.18.0 added the `honeycomb_folder_kinds` and `honeycomb_pair_rules` tables by migrations 000216 and 000217: the rows of its predecessor, one folder-kind override and one pair rule. */
return [
	'migrations' => [...$previous['migrations'], '000216Date20261218140000', '000217Date20261218160000'],
	'rows' => [
		...$previous['rows'],
		'honeycomb_folder_kinds' => ['user_id' => 'alice', 'folder_id' => 4245, 'kind' => 'backup'],
		'honeycomb_pair_rules' => ['user_id' => 'alice', 'folder_id' => 4245, 'partner_id' => 4246, 'keep_id' => 4245, 'position' => 0],
	],
];
