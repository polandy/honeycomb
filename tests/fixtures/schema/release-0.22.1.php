<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

$previous = require __DIR__ . '/release-0.21.0.php';

/** Pending, to be folded into the next release's file (TODO.md): added the table `honeycomb_selfolders_ahead` and the column `worked_at` of `honeycomb_selfolders_folders` (000222): the rows of its predecessor, with a file read ahead and the time a scan last worked. */
return [
	'migrations' => [...$previous['migrations'], '000222Date20261226130000'],
	'rows' => [
		...$previous['rows'],
		'honeycomb_selfolders_folders' => [...$previous['rows']['honeycomb_selfolders_folders'], 'worked_at' => 1765000050],
		'honeycomb_selfolders_ahead' => ['user_id' => 'alice', 'file_id' => 4245, 'etag' => 'etag-4245', 'unreadable' => false, 'document_ids' => 'xmp.did:4245', 'derived_ids' => 'xmp.did:4200', 'exif_key' => "2\x1F2026:12:01 10:00:00\x1FCanon\x1FR5", 'exif_subsec' => '12', 'content_hash' => 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855', 'pixel_hash' => 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855', 'pixel_etag' => 'etag-4245'],
	],
];
