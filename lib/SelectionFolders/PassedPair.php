<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

/** A pair that passed the re-check, with the run-log entry of its original's tag (SELFOLDERS-005). */
final readonly class PassedPair {
	public function __construct(
		public int $copyId,
		public TrashablePair $pair,
		public LogEntry $entry,
	) {
	}
}
