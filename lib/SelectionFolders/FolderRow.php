<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

/** One selection folder of the last scan, with the scan's pass and place (ADR 0104 `folders`). */
final readonly class FolderRow {
	public const string DONE = 'done';

	public function __construct(
		public int $folderId,
		public string $path,
		public bool $included,
		public ?string $trip,
		public string $scanId,
		public string $pass,
		public int $startedAt,
		public ?int $scannedAt,
		public bool $stopped,
		/** The kind the user switched the folder to; null for the kind of its name. */
		public ?string $kind = null,
		/** When the scan last started or ended a chunk; null for a scan before the reading ahead. */
		public ?int $workedAt = null,
	) {
	}
}
