<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

$previous = require __DIR__ . '/release-0.11.0.php';

/** Release 0.12.0 added the four `honeycomb_selfolders_*` tables by migration 000210: the rows of its predecessor plus one row of each. */
return [
	'migrations' => [...$previous['migrations'], '000210Date20261214120000'],
	'rows' => [
		...$previous['rows'],
		'honeycomb_selfolders_folders' => ['user_id' => 'alice', 'folder_id' => 4242, 'path' => '/Photos/Trip', 'included' => true, 'trip' => 'Trip', 'scan_id' => 'scan-4242', 'scan_pass' => 'match', 'started_at' => 1765000000, 'scanned_at' => 1765000100, 'stopped' => false, 'resolved_at' => 1765000200],
		'honeycomb_selfolders_files' => ['user_id' => 'alice', 'file_id' => 4243, 'kind' => 'jpeg', 'picture_id' => 77, 'folder_id' => 4242, 'path' => '/Photos/Trip/IMG_0001.jpg', 'size' => 1048576, 'etag' => 'etag-4243', 'role' => 'original', 'read_etag' => 'etag-4243', 'unreadable' => false, 'document_ids' => 'xmp.did:4243', 'derived_ids' => 'xmp.did:4200', 'exif_key' => '2026:12:01 10:00:00|Canon', 'exif_subsec' => '12', 'content_hash' => 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855', 'pixel_etag' => 'etag-4243', 'pixel_hash' => 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'],
		'honeycomb_selfolders_pairs' => ['user_id' => 'alice', 'scan_id' => 'scan-4242', 'folder_id' => 4242, 'copy_id' => 4244, 'originals' => '4243', 'rule' => 'document-id', 'pixels' => 'same', 'excluded' => false, 'not_a_copy' => false],
		'honeycomb_selfolders_log' => ['user_id' => 'alice', 'run_id' => 'run-4242', 'file_id' => 4244, 'folder_id' => 4242, 'action' => 'tag', 'tags' => 'Trip', 'recorded_at' => 1765000300, 'removed_at' => null],
	],
];
