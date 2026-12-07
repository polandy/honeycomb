<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

/** The migrations release 0.7.0 ran and one row per table with the columns it had, `missing_since` and `honeycomb_immich_retired` included. */
return [
	'migrations' => [
		'000200Date20261123200000',
		'000201Date20261204120000',
		'000202Date20261204130000',
		'000203Date20261206120000',
		'000204Date20261206130000',
	],
	'rows' => [
		'honeycomb_decisions' => [
			'source' => 'files', 'file_id' => 7, 'user_id' => 'alice', 'flag' => 'pick', 'rating' => 4, 'colour_label' => 'red',
			'keep_raw' => true, 'sidecar_etag' => 'etag-decision', 'updated_at' => 100, 'asset_id' => null, 'connection_id' => null,
			'missing_since' => 1000,
		],
		'honeycomb_folder_done' => ['file_id' => 11, 'user_id' => 'alice', 'photos' => 42, 'done_at' => 200],
		'honeycomb_folder_summary' => [
			'file_id' => 12, 'etag' => 'etag-folder', 'photos' => 10, 'bursts' => 2, 'bytes' => 123456789012, 'raw_bytes' => 98765,
			'oldest' => 300, 'newest' => 400, 'last_activity' => 500, 'previews' => '1,2,3', 'shot_days' => '2026-01-01', 'scanned_at' => 600,
		],
		'honeycomb_hashes' => ['file_id' => 13, 'etag' => 'etag-hash', 'hash' => '0123456789abcdef', 'method' => 2, 'updated_by' => 'bob'],
		'honeycomb_immich_assets' => [
			'connection_id' => 'conn1', 'asset_id' => 'asset-1', 'user_id' => 'alice', 'kind' => 'image', 'taken_at' => 700,
			'asset_updated_at' => '2026-01-01T00:00:00Z', 'camera_model' => 'X100V', 'written_flag' => 'pick', 'written_rating' => 3,
			'written_immich_rating' => 5, 'hidden' => true,
		],
		'honeycomb_immich_retired' => ['connection_id' => 'conn2', 'user_id' => 'alice', 'retired_at' => 1100],
		'honeycomb_positions' => [
			'user_id' => 'alice', 'folder_set_key' => 'set-key', 'folder_set' => '[1,2]', 'file_id' => 14, 'asset_id' => null,
			'taken_at' => 800, 'decided' => 3, 'total' => 9, 'updated_at' => 900,
		],
		'honeycomb_quality' => ['file_id' => 15, 'etag' => 'etag-quality', 'sharpness' => 0.5, 'focus_tile' => 4, 'method' => 1, 'updated_by' => 'bob'],
		'honeycomb_series' => ['user_id' => 'alice', 'status' => 'done'],
		'honeycomb_series_files' => ['user_id' => 'alice', 'file_id' => 16, 'series_id' => 1],
		'honeycomb_stats' => ['user_id' => 'alice', 'day' => '2026-01-01', 'metric' => 'decided', 'value' => 17],
		'honeycomb_tag_list' => ['user_id' => 'alice', 'tag' => 'travel'],
		'honeycomb_xmp_cache' => [
			'user_id' => 'alice', 'file_id' => 18, 'etag' => 'etag-xmp', 'kind' => 'sidecar', 'state' => 'read', 'reader' => 1,
			'flag' => 'pick', 'rating' => 2, 'colour_label' => 'blue', 'keep_raw' => false, 'reason' => 'none', 'tags' => '["a"]',
		],
	],
];
