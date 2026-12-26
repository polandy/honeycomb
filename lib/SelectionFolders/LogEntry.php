<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

/** One line of the run log: the tags a run adds to one picture, a picture step 1 left as it was, or a copy step 2 moved to the trash bin (ADR 0107, 0129). */
final readonly class LogEntry {
	public const string TAGGED = 'tagged';
	public const string SKIPPED = 'skipped';
	public const string TRASHED = 'trashed';

	/** @param list<string> $tags */
	public function __construct(
		public int $folderId,
		public int $fileId,
		public array $tags,
		public string $action,
		public int $recordedAt,
		public ?int $removedAt,
		public ?string $runId = null,
	) {
	}
}
