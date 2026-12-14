<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

/** A tag run: its id, the folders it covers and when it started (ADR 0107). */
final readonly class TagRunRow {
	/** @param list<int> $folderIds */
	public function __construct(
		public string $runId,
		public array $folderIds,
		public int $startedAt,
	) {
	}
}
