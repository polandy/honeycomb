<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

$previous = require __DIR__ . '/release-0.17.0.php';

/** Release 0.18.0 added the `honeycomb_folder_kinds` table by migration 000216: the rows of its predecessor and one folder-kind override. */
return [
	'migrations' => [...$previous['migrations'], '000216Date20261218140000'],
	'rows' => [
		...$previous['rows'],
		'honeycomb_folder_kinds' => ['user_id' => 'alice', 'folder_id' => 4245, 'kind' => 'backup'],
	],
];
