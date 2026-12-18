<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

use OCA\Honeycomb\Domain\Store\ReleasedFolders;

/** The *Resolved* folders release the duplicates lock: those the latest tag run logged a trashed copy for (SELFOLDERS-001.14, SELFOLDERS-006). */
final readonly class ResolvedFolders implements ReleasedFolders {
	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private ScanStore $store,
	) {
	}

	#[\Override]
	public function released(string $userId): array {
		$run = $this->store->latestRun($userId);
		if ($run === null) {
			return [];
		}
		$trashed = array_filter($this->store->logEntries($userId, $run->runId), static fn (LogEntry $entry): bool => $entry->action === LogEntry::TRASHED);
		return array_values(array_unique(array_map(static fn (LogEntry $entry): int => $entry->folderId, $trashed)));
	}
}
